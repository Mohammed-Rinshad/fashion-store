import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyA6A_F_OAj0uO4dkjj69okmLx_SAt-uDtU',
  authDomain: 'fashion-store-demo.firebaseapp.com',
  projectId: 'fashion-store-demo',
  storageBucket: 'fashion-store-demo.firebasestorage.app',
  messagingSenderId: '988743356413',
  appId: '1:988743356413:web:7614361ccef3cfe80bd394',
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)

export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => undefined)
