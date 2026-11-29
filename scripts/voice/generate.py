"""The spoken warnings of navigation mode, recorded once with ElevenLabs into public/voice/<key>.mp3
(they ship inside the app, so they play offline). The phrases are in src/data/voicePhrases.json.

    python3 scripts/voice/generate.py [--only KEY] [--force]

Voice "Sarah" (the same as the Cellarmate videos), model eleven_multilingual_v2, small mono mp3s.
The API key is read from $ELEVENLABS_API_KEY or ~/.config/elevenlabs/key, never from the repo.
Existing clips are kept unless --force (re-recording costs credits)."""
import json
import os
import sys
import urllib.request

VOICE = 'EXAVITQu4vr4xnSDxMaL'
MODEL = 'eleven_multilingual_v2'
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def api_key():
    key = os.environ.get('ELEVENLABS_API_KEY')
    path = os.path.expanduser('~/.config/elevenlabs/key')
    if not key and os.path.exists(path):
        key = open(path).read().strip()
    if not key:
        sys.exit('No ElevenLabs key: set ELEVENLABS_API_KEY or put it in ~/.config/elevenlabs/key')
    return key


def speak(text, out, key):
    # Calm and clear: steady, no style, a little slower is set by the punctuation in the phrases.
    body = json.dumps({
        'text': text, 'model_id': MODEL,
        'voice_settings': {'stability': 0.7, 'similarity_boost': 0.75, 'style': 0.0, 'use_speaker_boost': True},
    }).encode()
    req = urllib.request.Request(
        f'https://api.elevenlabs.io/v1/text-to-speech/{VOICE}?output_format=mp3_22050_32',
        data=body, method='POST',
        headers={'xi-api-key': key, 'Content-Type': 'application/json', 'Accept': 'audio/mpeg'})
    with urllib.request.urlopen(req, timeout=120) as resp, open(out, 'wb') as f:
        f.write(resp.read())


def main():
    phrases = json.load(open(os.path.join(ROOT, 'src', 'data', 'voicePhrases.json')))
    only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
    force = '--force' in sys.argv
    out_dir = os.path.join(ROOT, 'public', 'voice')
    os.makedirs(out_dir, exist_ok=True)
    key = api_key()
    for name, text in phrases.items():
        if only and name != only:
            continue
        out = os.path.join(out_dir, f'{name}.mp3')
        if os.path.exists(out) and not force:
            continue
        speak(text, out, key)
        print(out)


if __name__ == '__main__':
    main()
