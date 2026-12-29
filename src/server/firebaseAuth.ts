import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadProjectId(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '../firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as FirebaseAppletConfig;
      const projectId = parsed?.projectId?.trim();
      if (projectId && projectId !== 'remixed-project-id') {
        return projectId;
      }
    } catch {
      // try next path
    }
  }
  return null;
}

const configuredProjectId = loadProjectId();

export function isFirebaseVerifyReady(): boolean {
  return Boolean(configuredProjectId);
}

export function getFirebaseProjectId(): string | null {
  return configuredProjectId;
}

function getAdminApp() {
  if (!configuredProjectId) {
    throw new Error('Firebase project configuration is missing.');
  }
  // Needs no IAM — only verifies Firebase ID token signatures against Google public keys
  return getApps().length ? getApp() : initializeApp({ projectId: configuredProjectId });
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  name: string;
  provider: 'google' | 'apple';
}

export async function verifyFirebaseUserIdToken(idToken: string): Promise<VerifiedFirebaseIdentity> {
  const app = getAdminApp();
  const decoded = await getAuth(app).verifyIdToken(idToken);
  const signInProvider = decoded.firebase?.sign_in_provider;

  if (!decoded.uid) {
    throw new Error('Invalid identity token.');
  }

  let provider: 'google' | 'apple';
  if (signInProvider === 'apple.com') {
    provider = 'apple';
  } else if (signInProvider === 'google.com') {
    provider = 'google';
  } else {
    throw new Error(`Unsupported sign-in provider: ${signInProvider || 'unknown'}`);
  }

  const email = (decoded.email || `${decoded.uid}@privaterelay.appleid.com`).trim().toLowerCase();
  const name = (decoded.name || email.split('@')[0] || 'Player').trim().slice(0, 80);

  return {
    uid: decoded.uid,
    email,
    name,
    provider,
  };
}
