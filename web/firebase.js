import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection, doc, getDocFromServer, getDocsFromServer, getFirestore, onSnapshot, runTransaction,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const groups = ["classes", "banks", "games"];
const textEncoder = new TextEncoder();
const documentLimit = 900_000;
const workspaceChanged = Symbol("workspace changed");

export async function connectFirebase(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  await auth.authStateReady();
  let cache;

  function references(user) {
    const root = doc(db, "teachers", user.uid);
    return { root, group: name => collection(root, name) };
  }

  async function getWorkspace(user) {
    const refs = references(user);
    for (let attempt = 0; attempt < 4; attempt++) {
      const firstRevision = (await getDocFromServer(refs.root)).data()?.revision || 0;
      if (cache?.uid === user.uid && firstRevision === cache.revision) return cache;
      const snapshots = await Promise.all(groups.map(group => getDocsFromServer(refs.group(group))));
      const currentRevision = (await getDocFromServer(refs.root)).data()?.revision || 0;
      if (currentRevision !== firstRevision) continue;
      const state = Object.fromEntries(groups.map((group, index) => {
        const records = snapshots[index].docs.map(record => record.data()).sort((a, b) => b.created - a.created);
        return [group, records.map(record => JSON.parse(record.payload))];
      }));
      cache = { uid: user.uid, revision: currentRevision, state };
      return cache;
    }
    throw new Error("Un autre appareil enregistre des modifications. Réessayez dans un instant.");
  }

  function buildWrites(refs, before, after) {
    const writes = [];
    for (const group of groups) {
      const previous = new Map(before[group].map(item => [item.id, JSON.stringify(item)]));
      for (const item of after[group]) {
        const payload = JSON.stringify(item);
        if (previous.get(item.id) !== payload) {
          if (textEncoder.encode(payload).length > documentLimit) {
            throw new Error("Cet élément est trop volumineux. Réduisez le nombre de questions ou la longueur des textes.");
          }
          writes.push({ target: doc(refs.group(group), item.id), payload, existed: previous.has(item.id) });
        }
        previous.delete(item.id);
      }
      for (const id of previous.keys()) writes.push({ target: doc(refs.group(group), id) });
    }
    return writes;
  }

  return {
    onAuth: callback => onAuthStateChanged(auth, callback),
    signIn: () => signInWithPopup(auth, new GoogleAuthProvider()),
    signOut: () => signOut(auth),
    watchWorkspace(callback, onError) {
      const { root } = references(auth.currentUser);
      return onSnapshot(root, { includeMetadataChanges: true }, snapshot => {
        if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) callback();
      }, onError);
    },
    watchProjection(id, callback, onError) {
      const { group } = references(auth.currentUser);
      return onSnapshot(doc(group("games"), id), { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache) {
          onError();
          return;
        }
        if (!snapshot.exists()) {
          callback({ status: 404 });
          return;
        }
        const { name: title, status, players, clockStoppedAt, playStartedAt, progressiveStart, durationMinutes } = JSON.parse(snapshot.data().payload);
        callback({ status: 200, data: { title, status, players, clockStoppedAt, playStartedAt, progressiveStart, durationMinutes } });
      }, onError);
    },
    async request(path, options) {
      const user = auth.currentUser;
      if (!user) return { status: 401 };
      if (path !== "/api/state") return { status: 404 };
      if (!options) return { status: 200, data: await getWorkspace(user) };

      const update = JSON.parse(options.body);
      const baseline = cache?.uid === user.uid && cache.revision === update.revision ? cache : null;
      const refs = references(user);
      try {
        if (!baseline) throw workspaceChanged;
        const writes = buildWrites(refs, baseline.state, update.state);
        const revision = await runTransaction(db, async transaction => {
          const priorRevision = (await transaction.get(refs.root)).data()?.revision || 0;
          if (priorRevision !== update.revision) throw workspaceChanged;
          for (const { target, payload, existed } of writes) {
            if (payload === undefined) transaction.delete(target);
            else if (existed) transaction.update(target, { payload });
            else transaction.set(target, { payload, created: Date.now() });
          }
          transaction.set(refs.root, { revision: priorRevision + 1 });
          return priorRevision + 1;
        });
        cache = { uid: user.uid, revision, state: update.state };
        return { status: 200, data: { revision } };
      } catch (error) {
        if (error !== workspaceChanged) throw error;
        return { status: 409, data: {
          ...await getWorkspace(user),
          message: "Une modification a été enregistrée sur un autre appareil. Vérifiez le nouvel état avant de réessayer.",
        } };
      }
    },
  };
}
