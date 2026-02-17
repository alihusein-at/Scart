import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyAz3oqn02O9Wmv5XkRb9gm9iTb2M9tPK5U",
    authDomain: "scart-ae2e5.firebaseapp.com",
    databaseURL: "https://scart-ae2e5-default-rtdb.firebaseio.com",
    projectId: "scart-ae2e5",
    storageBucket: "scart-ae2e5.firebasestorage.app",
    messagingSenderId: "670869968622",
    appId: "1:670869968622:web:955be93f56bf992676c5ff",
    measurementId: "G-LMLD0H56GL"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

export { db };
