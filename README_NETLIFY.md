# Deploy Keynote Studio with Netlify Drop

## What to upload

Extract the full source archive. For Netlify Drop, upload `smart-piano-web/dist`. Confirm that `index.html`, `studio.css`, and `samples/` are directly inside that folder. Keep the Arduino project and exported data outside the upload folder.

Keynote Studio uses static HTML, CSS, and native JavaScript modules. The files in `dist` are the finished website. Leave the build command blank. For a Git-connected deploy from the `smart-piano-web` repository, `smart-piano-web/netlify.toml` sets the publish directory to `dist`. Make sure the connected branch contains that configuration and every file in `dist`. If you connected a separate repository that contains the entire ESP32 workspace, set its base directory to `smart-piano-web` and the publish directory to `dist`. Navigation uses fragments like `#songs`, so the server always receives a request for the same page. No SPA rewrite is needed.

## Recover from a 404

1. Open the site's **Deploys** page and check the published production deploy in **Deploy File Explorer**. `index.html` must be listed at the top level. Both the ESP32 workspace and `smart-piano-web` contain a nested web folder. Uploading either as the publish root leaves the home page without a root `index.html`.
2. In that same project's production deploy drop zone, drag in `smart-piano-web/dist`. When it says **Published**, open the site's base HTTPS address to test the home page. For the Song Library, use `/#songs` after the host name. [Netlify's 404 guide](https://docs.netlify.com/resources/troubleshooting/page-not-found-error-guide/)

## First deployment

1. Sign in to Netlify and select a team on the Free plan if you want to keep the deployment free. Free plan limits apply. [Netlify Free plan](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)
2. Open [Netlify Drop](https://app.netlify.com/drop) and drag in the folder that directly contains `index.html`.
3. Wait for the deploy to finish. Open the generated `https://…netlify.app` address in desktop Chrome or Edge and bookmark it. Netlify provides HTTPS for its generated address. [Netlify Drop guide](https://docs.netlify.com/deploy/create-deploys/) · [Netlify HTTPS](https://docs.netlify.com/manage/domains/secure-domains-with-https/https-ssl/)

The deployed site loads from Netlify, so you can stop the Python localhost server. The public site contains only the app and its sounds. MIDI files, songs, recordings, and lesson records are processed and stored by the browser. They are never posted to a cloud backend. The app still works offline when served from localhost.

## Connect the ESP32 on the deployed site

1. Connect the board with a USB data cable and close Arduino Serial Monitor or any other app with the port open.
2. Open the actual HTTPS site in desktop Chrome or Edge. Click **Connect ESP32**, select the board’s serial port in the browser dialog, and grant access to this site.
3. Play a key. The virtual key should light up and the laptop should play the sound. If needed, open **Settings and Diagnostics** to run the audio test and look for matching `NOTE_ON` and `NOTE_OFF` messages.

The browser opens the port at 115200 baud and communicates directly with the connected board. The Netlify server does not connect to the ESP32. The new HTTPS origin will request its own device permission. [Chrome Web Serial guide](https://developer.chrome.com/docs/capabilities/serial/)

## Move your saved songs and recordings

Localhost, `127.0.0.1`, and your Netlify address each have separate browser storage. Open the exact address where your data was saved before migrating it.

1. In **Song Library** on the old address, select a song and click **Export song JSON**. On the new site, expand **Import a song backup**, choose the `.song.json` file, and click **Save song**. Importing creates a draft. Saving adds a separate copy even if that title is already present.
2. In **Recording Studio**, select a saved take and click **Load**. Expand **Timeline, note editing and file export** and choose **Export JSON**. On the new site, use **Import JSON** in the same panel and click **Save**.
3. Play each restored item on the new address. Keep your JSON backups private and separate from the deployment folder. Lesson scores, in-progress sessions, pad assignments, and preferences stay in the origin where they were saved.

## Update without changing the URL

After editing `smart-piano-web/dist`, open the **existing** Netlify project and drag the updated `dist` folder into its production deploy drop zone on the **Deploys** page. Refresh the same HTTPS address after the deploy finishes. Data remains available in the same browser profile while the site address stays the same. [Updating a manual deploy](https://docs.netlify.com/deploy/create-deploys/#drag-and-drop)

To regenerate the ZIP from the project folder in PowerShell:

```powershell
Compress-Archive -Path .\smart-piano-web\dist\* -DestinationPath .\Keynote_Studio_Netlify.zip -Force
```

## Verification after uploading

Check virtual piano audio, song import and playback, a recording save/reload, an ESP32 key press, and reconnection after unplugging. Browser tests use simulated USB input. A live Netlify deploy and physical USB communication need a separate check after you publish.
