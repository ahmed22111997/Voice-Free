// Content of the API documentation page (/developers/), in English.
export const UPDATED_API = '2026-12-19';

export function developersBody(SITE) {
  const B = SITE;
  return `
      <h1>Voice free API</h1>
      <p class="muted">Turn text into natural speech from your own apps, bots and scripts: 300+ neural voices in 70+ languages, MP3 audio with subtitle timings.</p>

      <section>
        <h2>1. Get an API key</h2>
        <p>Create a free account on <a href="/">Voice free</a>, open <b>Account settings → API keys</b> and click <b>Create key</b>. The key starts with <code>vf_</code> and is shown only once: keep it secret, like a password, and never put it in web pages or apps that other people can download.</p>
        <p>Send it with every request in the <code>Authorization</code> header:</p>
        <pre><code>Authorization: Bearer vf_your_key_here</code></pre>
      </section>

      <section>
        <h2>2. Make speech</h2>
        <p><code>POST ${B}/api/v1/tts</code></p>
        <table>
          <thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead>
          <tbody>
            <tr><td><code>text</code></td><td>string, required</td><td>The text to read, up to <b>1,200 characters</b> per request.</td></tr>
            <tr><td><code>voice</code></td><td>string</td><td>A voice id from <a href="#voices">the voices list</a>. Default <code>en-US-AriaNeural</code>.</td></tr>
            <tr><td><code>rate</code></td><td>number</td><td>Speed in percent, −50 to 100. Default 0.</td></tr>
            <tr><td><code>pitch</code></td><td>number</td><td>Pitch in Hz, −50 to 50. Default 0.</td></tr>
            <tr><td><code>volume</code></td><td>number</td><td>Volume in percent, −50 to 50. Default 0.</td></tr>
            <tr><td><code>format</code></td><td>string</td><td><code>mp3</code> (default): the response is the MP3 file. <code>json</code>: the audio as base64 with subtitle timings.</td></tr>
          </tbody>
        </table>

        <h3>curl</h3>
        <pre><code>curl -X POST ${B}/api/v1/tts \\
  -H "Authorization: Bearer $VOICEFREE_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"text": "Hello from Voice free!", "voice": "en-US-AriaNeural"}' \\
  --output hello.mp3</code></pre>

        <h3>JavaScript (Node.js 18+)</h3>
        <pre><code>import { writeFile } from 'node:fs/promises';

const res = await fetch('${B}/api/v1/tts', {
  method: 'POST',
  headers: { Authorization: \`Bearer \${process.env.VOICEFREE_KEY}\`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: 'مرحبا بيك في Voice free', voice: 'ar-EG-SalmaNeural', rate: 10 }),
});
if (!res.ok) throw new Error((await res.json()).error.message);
await writeFile('speech.mp3', Buffer.from(await res.arrayBuffer()));
console.log('Characters left today:', res.headers.get('X-Characters-Remaining'));</code></pre>

        <h3>Python</h3>
        <pre><code>import os, requests

r = requests.post(
    "${B}/api/v1/tts",
    headers={"Authorization": f"Bearer {os.environ['VOICEFREE_KEY']}"},
    json={"text": "Bonjour tout le monde !", "voice": "fr-FR-YvetteNeural"},
    timeout=30,
)
r.raise_for_status()
open("speech.mp3", "wb").write(r.content)</code></pre>

        <h3>JSON response (<code>"format": "json"</code>)</h3>
        <pre><code>{
  "audio": "SUQzBAAAAAAA...",      // MP3, base64
  "format": "mp3",
  "duration": 2.42,                // seconds
  "cues": [[0.1, 2.4, "Hello from Voice free!"]],   // [start, end, sentence] in seconds
  "characters": 22,
  "prosody_ignored": false,        // true if the voice ignored rate/pitch/volume
  "usage": { "used": 1022, "limit": 20000, "remaining": 18978 }
}</code></pre>
        <p>For texts longer than 1,200 characters, split them at sentence ends and join the MP3 files in order: MP3 parts can simply be concatenated.</p>
      </section>

      <section id="voices">
        <h2>3. Voices</h2>
        <p><code>GET ${B}/api/v1/voices</code>: no key needed. Returns a list like:</p>
        <pre><code>[{ "id": "en-US-AriaNeural", "name": "Aria", "locale": "en-US", "gender": "Female", "tags": ["Positive", "Confident"] }, ...]</code></pre>
        <p>Popular voices: <code>en-US-AriaNeural</code>, <code>en-US-AndrewNeural</code>, <code>en-GB-SoniaNeural</code>, <code>ar-EG-SalmaNeural</code>, <code>ar-SA-HamedNeural</code>, <code>fr-FR-YvetteNeural</code>, <code>es-ES-ElviraNeural</code>, <code>de-DE-TanjaNeural</code>, <code>pt-BR-FranciscaNeural</code>, <code>tr-TR-EmelNeural</code>, <code>id-ID-GadisNeural</code>.</p>
      </section>

      <section>
        <h2>4. Usage and limits</h2>
        <p><code>GET ${B}/api/v1/usage</code> (with your key) returns today's usage without counting anything:</p>
        <pre><code>{ "used": 1022, "limit": 20000, "remaining": 18978, "resets_in_seconds": 41200 }</code></pre>
        <ul>
          <li><b>Free plan:</b> 20,000 characters a day per account (all your keys together). The count resets at 00:00 UTC.</li>
          <li>Up to 1,200 characters per request, and up to 5 keys per account.</li>
          <li>Characters are counted when a request is accepted. Every response includes the headers <code>X-Characters-Used</code>, <code>X-Characters-Limit</code> and <code>X-Characters-Remaining</code>.</li>
        </ul>
      </section>

      <section>
        <h2>5. Errors</h2>
        <p>Errors return JSON: <code>{ "error": { "code": "daily_limit", "message": "..." } }</code></p>
        <table>
          <thead><tr><th>HTTP</th><th>code</th><th>Meaning</th></tr></thead>
          <tbody>
            <tr><td>400</td><td><code>empty_text</code>, <code>text_too_long</code>, <code>invalid_voice</code>, <code>invalid_json</code></td><td>Fix the request.</td></tr>
            <tr><td>401</td><td><code>missing_api_key</code>, <code>invalid_api_key</code></td><td>No key, a wrong key, or a revoked key.</td></tr>
            <tr><td>429</td><td><code>daily_limit</code></td><td>Today's characters are used up. <code>Retry-After</code> says when it resets.</td></tr>
            <tr><td>502</td><td><code>synthesis_failed</code></td><td>The voice service failed. Try again, or try another voice.</td></tr>
            <tr><td>503</td><td><code>unavailable</code>, <code>not_configured</code></td><td>Temporary problem on our side.</td></tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2>6. Fair use</h2>
        <p>The API is free and offered as is, without guarantees of availability. Don't use it to impersonate real people, for spam, or for anything illegal; keys used that way are revoked. See the <a href="/terms/">Terms of Use</a>.</p>
      </section>`;
}
