import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAnalytics } from 'firebase/analytics';

const firebaseConfig = {
  apiKey: "AIzaSyBa5nEKn49Iw9YDJWtXkWgqUwrVAGOjirY",
  authDomain: "wealth-vs-knowledge.firebaseapp.com",
  projectId: "wealth-vs-knowledge",
  storageBucket: "wealth-vs-knowledge.firebasestorage.app",
  messagingSenderId: "897168344694",
  appId: "1:897168344694:web:f99bfcc95a603307928157",
  measurementId: "G-Z9H7RRK6Z5"
};

const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
export const db = getFirestore(app);