"use client";

/**
 * Pick a PDF from Google Drive and download it in the browser.
 *
 * Uses the narrowest Drive permission ("drive.file"): the app can only open
 * the files the person picks, never browse their Drive. The Google token
 * stays in the browser and is never sent to our server.
 *
 * Needs NEXT_PUBLIC_GOOGLE_CLIENT_ID and NEXT_PUBLIC_GOOGLE_API_KEY from a
 * Google Cloud project with the Drive API and Picker API enabled.
 */

/* Minimal shapes of the Google scripts we use. */
type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
type PickerDoc = { id: string; name: string; mimeType: string };
type PickerResult = { action: string; docs?: PickerDoc[] };
type GoogleApis = {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback?: (error: { type: string }) => void;
      }): { requestAccessToken(options?: { prompt?: string }): void };
    };
  };
  picker: {
    PickerBuilder: new () => PickerBuilder;
    DocsView: new (viewId?: string) => { setMimeTypes(types: string): unknown; setIncludeFolders(v: boolean): unknown; setMode(mode: string): unknown };
    ViewId: { DOCS: string };
    DocsViewMode: { LIST: string };
    Feature: { SUPPORT_DRIVES: string };
    Action: { PICKED: string; CANCEL: string };
  };
};
type PickerBuilder = {
  addView(view: unknown): PickerBuilder;
  enableFeature(feature: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setTitle(title: string): PickerBuilder;
  setCallback(callback: (result: PickerResult) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
};

declare global {
  interface Window {
    google?: GoogleApis;
    gapi?: { load(name: string, callback: () => void): void };
  }
}

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
const apiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? "";
// The Cloud project number is the first part of the OAuth client id.
const appId = clientId.split("-")[0] ?? "";

export const driveConfigured = Boolean(clientId && apiKey);

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  if (!scripts.has(src)) {
    scripts.set(
      src,
      new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
          scripts.delete(src);
          reject(new Error("Couldn't reach Google. Check the internet connection and try again."));
        };
        document.head.appendChild(script);
      }),
    );
  }
  return scripts.get(src)!;
}

let ready: Promise<void> | null = null;

/** Loads Google's scripts ahead of time, so the sign-in popup opens straight from the click. */
export function preloadDrivePicker(): Promise<void> {
  ready ??= Promise.all([
    loadScript("https://accounts.google.com/gsi/client"),
    loadScript("https://apis.google.com/js/api.js").then(
      () => new Promise<void>((resolve) => window.gapi!.load("picker", () => resolve())),
    ),
  ]).then(() => undefined);
  ready.catch(() => (ready = null));
  return ready;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return Promise.resolve(cachedToken.value);
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (response) => {
        if (!response.access_token) return reject(new Error("Google sign-in was cancelled."));
        cachedToken = { value: response.access_token, expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000 };
        resolve(response.access_token);
      },
      error_callback: (error) =>
        reject(
          new Error(
            error.type === "popup_closed"
              ? "The Google window closed before sign-in finished. If Google showed an error in that window, try again and take a screenshot of it before closing."
              : "Google sign-in was blocked. Allow pop-ups for this site and try again.",
          ),
        ),
    });
    client.requestAccessToken({ prompt: "" });
  });
}

/** Opens Google's file picker. Resolves with the chosen PDF, or null if cancelled. */
export async function pickPdfFromDrive(): Promise<File | null> {
  if (!driveConfigured) throw new Error("Google Drive isn't set up for this app yet.");
  await preloadDrivePicker();
  const token = await getToken();
  const google = window.google!;

  const doc = await new Promise<PickerDoc | null>((resolve) => {
    const view = new google.picker.DocsView(google.picker.ViewId.DOCS);
    view.setMimeTypes("application/pdf");
    view.setIncludeFolders(true);
    view.setMode(google.picker.DocsViewMode.LIST);
    new google.picker.PickerBuilder()
      .addView(view)
      .enableFeature(google.picker.Feature.SUPPORT_DRIVES)
      .setOAuthToken(token)
      .setDeveloperKey(apiKey)
      .setAppId(appId)
      .setTitle("Choose a work order PDF")
      .setCallback((result) => {
        if (result.action === google.picker.Action.PICKED) resolve(result.docs?.[0] ?? null);
        else if (result.action === google.picker.Action.CANCEL) resolve(null);
      })
      .build()
      .setVisible(true);
  });
  if (!doc) return null;

  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) {
    if (response.status === 401) cachedToken = null;
    throw new Error("Couldn't download that file from Google Drive. Try again, or download it and upload from the computer.");
  }
  const name = doc.name.toLowerCase().endsWith(".pdf") ? doc.name : `${doc.name}.pdf`;
  return new File([await response.blob()], name, { type: "application/pdf" });
}
