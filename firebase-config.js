// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyACaXkNLvemTt-X7K-vfI2koGJrrMLW4-U",
  authDomain: "focus-lab-1b663.firebaseapp.com",
  projectId: "focus-lab-1b663",
  storageBucket: "focus-lab-1b663.firebasestorage.app",
  messagingSenderId: "878627963202",
  appId: "1:878627963202:web:baa77f3307653b9cbbc8db",
  measurementId: "G-2TW5VCGG0S"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
