# Yap: Audio to Text, for Nextcloud

**Languages:** [English](README.md) · [Deutsch (DACH / DSGVO)](README.de.md) · [Português (Brasil & Portugal / LGPD)](README.pt-BR.md)


Turns audio and video files in Nextcloud into text. Speech recognition runs in the browser of the person who asks for it, on their own computer. The recording comes from your Nextcloud, the text goes back to your Nextcloud, and no AI service sees either.

![A council meeting written down line by line in Nextcloud, with its times, a player and buttons to save it](https://yapapp.cc/images/yap-nextcloud-preview.png)

## What it does

- **In Files:** the menu of every audio and video file has "Turn into text".
- **On its own page:** your newest recordings, a file from your computer (it is not uploaded), and Dictate.
- The text appears line by line, with times. Click a time to hear that line again, correct the line, then save the text as TXT, SRT or VTT beside the recording. A file that is already there is never written over.
- 99 languages, found by itself or chosen. The app speaks English, German, French, Dutch, Spanish, Italian and Brazilian Portuguese.

## What the server needs

Nextcloud 33, 34 or 35, and about 850 MB of storage for the speech models. No graphics card, no Docker, no Python, no background worker, no API key.

The server fetches the model files from Hugging Face the first time someone needs them (`huggingface.co` and its download hosts must be reachable for that), checks their SHA-256, and keeps them. To fetch them beforehand:

    occ yap:download-model

## What each person's computer needs

| Browser | Speech model | Download, once |
|---|---|---|
| Chrome, Edge and other Chromium browsers on a computer with a graphics chip and 8 GB of memory | OpenAI Whisper large-v3-turbo | about 565 MB, from your Nextcloud |
| Everything else, Firefox and Safari included | OpenAI Whisper small, on the processor | about 250 MB, from your Nextcloud |

The small model makes more mistakes, most of all in names and in languages other than English. The page says when it was used.

Measured on one MacBook with an Apple chip, December 2026: a German recording of 1:46 took 12 seconds with the large model and 20 seconds with the small one; ten minutes took 54 seconds with the large one.

## Installing

Download `yap-<version>.tar.gz` from [Releases](https://github.com/founden-bot/yap-nextcloud/releases), unpack it in the folder your Nextcloud takes extra apps from (`custom_apps` in the Docker image, `apps` elsewhere), and enable it:

    tar -xzf yap-1.0.0.tar.gz -C /var/www/html/custom_apps
    occ app:enable yap

Removing it: `occ app:remove yap`. Texts people saved stay in their Files.

## Where data goes

| What | Where it goes |
|---|---|
| Recordings | From your Nextcloud to the browser of the person who opens them. Nowhere else. |
| Texts | From that browser to that person's Files, when they press Save. |
| Speech models | From Hugging Face to your server, once. From your server to each browser, once. |
| Yap Pro, only for a person who signs in to it | Their email address and the code from the email go from your server to yapapp.cc. After that your server asks yapapp.cc at most twice a day whether the plan runs, sending a random credential made on your server. |

There is no usage tracking in the app.

## Free and Pro

Free, without an account: the first 10 minutes of each recording, and dictation of up to 10 minutes at a time. [Yap Pro](https://yapapp.cc/nextcloud) reads recordings of up to 4 hours. The same plan runs Yap on Mac, Windows, iPhone and Android. Each person signs in on the app's page with the email address of their plan.

## Building it

    npm ci
    npm run build

makes `dist/yap` and the release archive. PHP is in `lib/`, the page in `src/`. `src/speech/` and `vendor/` are shared with yapapp.cc: the first is Yap's own code, the second the published builds of @huggingface/transformers 4.3.0 (Apache-2.0) and ONNX Runtime Web (MIT). `scripts/models.mjs` pins the model files.

## Licence

AGPL-3.0-or-later. The speech models are OpenAI's Whisper, MIT. Not affiliated with Nextcloud GmbH; Nextcloud is their trademark.

Questions: hello@yapapp.cc or an issue here.

## Yap Pro & Offline Switcher

- **Yap Pro (direct checkout, 10-day free trial):** [$49 first year ($6.90/month or $99 one-time Lifetime launch offer)](https://yapapp.cc/pricing?utm_source=nextcloud&utm_medium=readme&utm_campaign=yap-nextcloud) across Mac, Windows, iPhone, Android, and browser extensions.
- **Switching from Wispr Flow, Superwhisper, MacWhisper, or Dragon?** [Convert your existing word list to `custom-words.json` in your browser](https://yapapp.cc/switch?utm_source=nextcloud&utm_medium=readme&utm_campaign=yap-nextcloud).

## Official Storefronts & Browser Add-ons

- **Mac & Windows Desktop App + 2027 Custom Words Starter Kit (itch.io):** https://yapdictation.itch.io/yap-offline-dictation
- **Firefox Voice Typing Add-on (Free, 100% local):** https://addons.mozilla.org/en-US/firefox/addon/yap-voice-typing-dictation/
- **Firefox Audio to Text Add-on (Free, first 60 min/file local):** https://addons.mozilla.org/en-US/firefox/addon/audio-to-text-by-yap/
- **ONLYOFFICE Desktop & Docs Plugin (100% local):** https://founden-bot.github.io/yap-onlyoffice/
- **Yap Pro ($49 first year, $69/yr after, or $99 Lifetime):** https://yapapp.cc/pricing

## 2027 Privacy-Pro Workflow Kit & LibreOffice Companion
- [Yap Offline Dictation for LibreOffice Writer v1.0.1 (.oxt, MIT)](./libreoffice-companion/yap-libreoffice-1.0.1.oxt)
- [Offline HIPAA & GDPR Interview Transcription Protocol](./workflow-kit/irb-gdpr-offline-dictation-protocol.md)
- [Clinical, Legal & Qualitative Research Custom Words Pack (JSON)](./workflow-kit/clinical-legal-research-custom-words-2027.json)

## Back-to-Work 2027 & Offline Transcription

- **Back-to-Work 2027 Setup & Offers (Mac, Windows, iPhone, Android):** [yapapp.cc/back-to-work](https://yapapp.cc/back-to-work?utm_source=github&utm_medium=readme&utm_campaign=yap-nextcloud) ($49 first year, $99 one-time Lifetime, or free 14-day trial with 2 minutes free before creating an account)
- **Free In-Browser Offline Audio Transcription (zero upload, speaker labels):** [yapapp.cc/offline-transcription](https://yapapp.cc/offline-transcription?utm_source=github&utm_medium=readme&utm_campaign=yap-nextcloud)
