import { emptyState } from './schedule.js';

let opening;

function database() {
    if (!opening) {
        opening = new Promise((resolve, reject) => {
            const request = indexedDB.open('pillon', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('app');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    return opening;
}

export async function readState() {
    const db = await database();
    return new Promise((resolve, reject) => {
        const request = db.transaction('app').objectStore('app').get('state');
        request.onsuccess = () => resolve(request.result ?? emptyState());
        request.onerror = () => reject(request.error);
    });
}

export async function updateState(update) {
    const db = await database();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('app', 'readwrite');
        const store = transaction.objectStore('app');
        const request = store.get('state');
        let state;
        request.onsuccess = () => {
            state = request.result ?? emptyState();
            if (update(state) !== false) {
                state.revision = Math.max(Date.now(), state.revision + 1);
                store.put(state, 'state');
            }
        };
        transaction.oncomplete = () => resolve(state);
        transaction.onabort = () => reject(transaction.error ?? Error('Local storage write failed'));
    });
}
