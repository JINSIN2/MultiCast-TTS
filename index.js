// MultiCast TTS — ElevenLabs multi-voice TTS for SillyTavern
// (internal ids stay 'voice_cast' so existing settings and saved scripts keep working)
// Extracts dialogue + inner thoughts with a separate LLM call, tags speaker/gender/emotion,
// and plays each line with its own ElevenLabs voice (audio tags supported on v3/v4).

const MODULE_NAME = 'voice_cast';
const LOG = '[MultiCast TTS]';

// Text to Speech page — the generation History panel lives here
const ELEVENLABS_HISTORY_URL = 'https://elevenlabs.io/app/speech-synthesis/text-to-speech';

const MODELS = [
    { id: 'eleven_v4', label: 'Eleven v4 (오디오 태그 O)', tags: true, v4: true },
    { id: 'eleven_v4_turbo', label: 'Eleven v4 Turbo (오디오 태그 O)', tags: true, v4: true },
    { id: 'eleven_v3', label: 'Eleven v3 (오디오 태그 O)', tags: true, snapStability: true },
    { id: 'eleven_multilingual_v2', label: 'Multilingual v2 (태그 X)', tags: false },
    { id: 'eleven_flash_v2_5', label: 'Flash v2.5 (태그 X)', tags: false },
    { id: 'eleven_turbo_v2_5', label: 'Turbo v2.5 (태그 X)', tags: false },
];

const defaultSettings = Object.freeze({
    enabled: true,
    autoPlay: false,
    pregenerate: false,
    highlight: true,
    quickButtons: false,     // show 🔊/📜 on the message itself instead of only in the … menu
    lineButtons: false,      // small ▶ next to each line that already has audio
    readMode: 'off',         // 'off' | 'all' (make every line on arrival) | 'tap' (classify on arrival, make a line when tapped)
    includeThoughts: true,
    preferTranslation: true, // legacy, replaced by voiceLang
    voiceLang: 'display',    // 'display' (what's on screen) | 'original' | 'translate'
    translateTo: 'English',
    translationWaitSec: 0,

    profileId: '',
    maxTokens: 4096,
    contextChars: 1500,
    fastClassify: true,      // number the quotes locally; the AI only answers who/how per number
    inlineTags: false,       // the RP model marks each line with <v n="who" e="how"> — no classifier call at all
    holdToPlay: false,       // press and hold a line of dialogue to hear it (a short tap stays free for translators)
    soloBots: {},            // { botKey: true } — 1인 모드: no AI classification, every quote is the bot's line
    extraInstructions: '',
    pacing: 'off',           // legacy preset (2.8.0+: the pause sliders below)
    pauseSame: 0,            // ms before the same speaker's next line
    pauseChange: 0,          // ms when the speaker changes
    pauseNarr: 0,            // × how long narration in between takes to read (0 = ignore it)
    pauseBetween: 600,       // ms when going on to the next message
    continuePlay: false,     // after a message, go on to the next one
    continueMode: 'saved',
    stepMode: false,
    listenOnly: {},          // per bot: { on: bool, keys: [...], known: [...], others: bool, dropped: [...] } — 특정 캐릭터만 듣기
    rate: 1,                 // playback speed (no credits — applies to saved audio too)
    panelTab: 'start',       // settings window: the tab that was open last
    openGroups: ['start', 'cast'],         // one line per ⏭ press (waits after each line)   // 'saved' (only messages that already have audio — no credits) | 'all'
    emotionLevel: 'natural', // 'subtle' | 'natural' | 'strong' — how big the delivery tags may get

    model: 'eleven_v4',
    stability: 0.5,
    similarity: 0.75,
    normalize: true, // 목소리 크기 자동 맞춤: voices that come out louder than the others are turned down to match
    loudStats: {},   // per voice id: [clips measured (max 30), mean loudness in dB, day last heard]
    useTags: true,
    v4Tags: true, // v4 models: every direction of a line in one bracket, two-part tags from the classifier
    thoughtTag: 'whispering',
    concurrency: 2,
    volume: 1,
    audioCacheMB: 300,

    maleVoiceId: '',
    femaleVoiceId: '',
    unknownVoiceId: '',
    sfxBlock: '',            // 🚫 sounds never played or made: names, one per line or comma ("sheets rustle")
    sfxEnabled: false,
    skipHidden: false,       // messages hidden from the AI are still read; on → skipped like notices
    showClassifyTime: false, // a short note with how long each classification took
    playerSeen: false,      // ⏯ while idle plays the message filling the screen (off: goes on from the line heard last)
    player: true,           // bottom mini player (swipe up / tap the little handle)       
    sfxVoiceId: '',
    sfxLocal: true,
    // other voice services (through SillyTavern's own server routes; keys stay in its secret store)
    geminiOn: false,
    geminiModel: 'gemini-3.8-flash-tts',
    geminiApi: 'makersuite',  // 'makersuite' (Google AI Studio key) or 'vertexai' (the Vertex AI setup of SillyTavern's chat connection)
    sentenceTags: false,     // long lines: the delivery may change from one sentence to the next (cues inside the line)
    fishOn: false,           // Fish Audio voices (through the MultiCast Sound plugin, key kept on the server)
    fishModel: 'drama-3',
    fishLatency: 'normal',   // normal = best quality | balanced | low
    fishVoices: '',
    fishMine: [],   // the user's own Fish Audio voices as last listed (used when the list cannot be fetched)          // extra voice ids from Fish's public library, "name=id" per line
    minimaxOn: false,
    minimaxModel: 'speech-02-hd',
    minimaxHost: 'https://api.minimax.io',
    minimaxVoices: '',       // one voice per line: "name=voice_id" or just "voice_id"
    sfxGenerate: true,       // no sound file fits → let ElevenLabs make the sound from the [tag] (off: such sounds are skipped)
    adultSfx: false,         // 🔞 also tag intimate sounds in adult scenes (kissing, wet sounds, skin slapping …)
    sfxOverlay: false,       // play sound effects under the voices instead of as their own turn
    bgm: true,               // 🎵 장면 배경음악: own looping sounds named "... music" are laid under a scene by its mood
    bgmAuto: false,          // no piece in the list fits the scene → have one made (needs the server plugin; costs credits)
    bgmSeconds: 10,          // …of this length
    bgmAutoMax: 5,           // …at most this many a day (0 = no limit)
    bgmAutoLog: [0, 0],      // [day, pieces made that day]
    bgmVolume: 0.25,         // how loud that music plays (the other loops play at 0.3)
    directLines: [],         // 🎙️ 대사 스튜디오: [{ who, text }] — who is "c:<character>" or "v:<voice id>"
    song: null,              // 🎤 노래 공장: what was typed and chosen last (the audio itself is kept in memory only)
    sfxGenSeconds: 3,        // length asked for a one-off sound from the sound-effect model (0 = let the model decide, which costs more)
    sfxEngine: true,         // with the MultiCast Sound server plugin: missing sounds come from the sound-effect model, not a voice
    soundPluginSeen: false,  // the plugin answered once → look for it again at every start (no request is made before that)
    customSfxOpen: false,    // 내 효과음 list unfolded in the settings window
    sfxPackState: {},        // 내 효과음 packs: { [pack name]: { off, open } } — '' is "직접 추가"
    customSfx: [],           // [{ id, name, words }] — user's own sound files (audio kept in IndexedDB, not in settings)          // bundled CC0 sound files first (free, any model); ElevenLabs tag only when nothing fits
    cast: [],        // shared cast (applies to every bot)
    castByBot: {},   // { 'char:<avatar>' | 'group:<id>': [entries] }
    castAutoSeen: {}, // { botKey: [names already auto-filled] }
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function getSettings() {
    const { extensionSettings } = SillyTavern.getContext();
    if (!extensionSettings[MODULE_NAME]) {
        extensionSettings[MODULE_NAME] = structuredClone(defaultSettings);
    }
    const s = extensionSettings[MODULE_NAME];
    for (const key of Object.keys(defaultSettings)) {
        if (!Object.hasOwn(s, key)) {
            s[key] = structuredClone(defaultSettings[key]);
        }
    }
    if (!Array.isArray(s.cast)) s.cast = [];
    if (!s.castByBot || typeof s.castByBot !== 'object') s.castByBot = {};
    if (!s.castAutoSeen || typeof s.castAutoSeen !== 'object') s.castAutoSeen = {};
    if (ensureCastIds(s)) setTimeout(save, 0); // new ids are saved right away so they stay the same after a reload
    if (!s._migratedVoiceLang) {
        if (s.preferTranslation === false) s.voiceLang = 'original';
        s._migratedVoiceLang = true;
    }
    if (!['display', 'original', 'translate'].includes(s.voiceLang)) s.voiceLang = 'display';
    // v1.2 migration: thinking models need more room than the old 2048 default
    if (!s._migratedMaxTokens) {
        if (Number(s.maxTokens) === 2048) s.maxTokens = 4096;
        s._migratedMaxTokens = true;
    }
    // Enable the requested player default once for existing installations too.
    // Later changes made with its checkbox remain respected.
    if (!s._migratedPlayerDefaultOn) {
        s.player = true;
        s._migratedPlayerDefaultOn = true;
    }
    // 2.8.0: 호흡 preset → sliders
    if (!s._migratedPauseSliders) {
        const p = PACING[s.pacing];
        if (p) Object.assign(s, { pauseSame: p.same, pauseChange: p.change, pauseNarr: p.perChar / 12, pauseBetween: p.between });
        s._migratedPauseSliders = true;
    }
    // 2.6.3: 빠른 분류 left BETA and is on by default — switch it on once for existing installs too.
    if (!s._migratedFastClassifyOn) {
        s.fastClassify = true;
        s._migratedFastClassifyOn = true;
    }
    // Preserve the previously visible buttons once; future visibility is independent of listening mode.
    if (!s._migratedIndependentLineButtons) {
        if (s.readMode === 'all' || s.readMode === 'tap') s.lineButtons = true;
        s._migratedIndependentLineButtons = true;
    }
    return s;
}

// Keep the existing persisted fields compatible with older exported settings.
function listeningMode() {
    const s = getSettings();
    if (s.readMode === 'all' || s.readMode === 'tap') return 'read';
    return s.autoPlay ? 'auto' : 'manual';
}

function setListeningMode(mode, precreate = false) {
    const s = getSettings();
    s.autoPlay = mode === 'auto';
    s.readMode = mode === 'read' ? (precreate ? 'all' : 'tap') : 'off';
    s.pregenerate = mode === 'manual' && !!precreate;
    save();
}

function syncListeningUI() {
    const mode = listeningMode();
    const s = getSettings();
    $('#voice_cast_listening_mode').val(mode);
    $('#voice_cast_precreate_options').toggle(mode !== 'auto');
    $('#voice_cast_precreate').prop('checked', mode === 'read' ? s.readMode === 'all' : s.pregenerate);
    $('#voice_cast_listening_hint').text(mode === 'auto'
        ? '새 답변을 바로 읽어줘요 · 크레딧 사용'
        : mode === 'read'
            ? '새 답변을 분류해두고, 누른 대사만 음성을 만들어요'
            : '🔊를 누르면 그 메시지를 읽어줘요');
}

function save() {
    SillyTavern.getContext().saveSettingsDebounced();
    queueCastChangeCheck();
}

function modelInfo(id) {
    // Unknown (custom-typed) models: assume audio tags work — the "use tags" checkbox still controls it.
    return MODELS.find(m => m.id === id) ?? { id, label: id, tags: true, snapStability: /^eleven_v3/.test(id), v4: /^eleven_v4/.test(id) };
}

/**
 * v4-style tags: one bracket holds every direction for the line ("[soft-spoken, anxious, whispering]"),
 * and a line's own tag may have two parts (a feeling and a manner). Older tag models keep one bracket per tag.
 */
function v4Tags() {
    const s = getSettings();
    return !!s.useTags && s.v4Tags !== false && !!modelInfo(s.model).v4;
}

/** The classifier's rule for a line's delivery tag. `key` is how the field is written in that output format. */
// 🔞 on: how lines can sound in adult scenes (offered only then, and only for those scenes)
// (the second half is for the one doing the talking: without it a composed character got "cold" on every line)
const INTIMATE_DELIVERY = 'breathy, breathless, husky, husky and low, sultry, needy, dazed, trembling, voice trembling, shaky, strained, moaning, soft moan, stifled moan, low groan, grunting, panting, heavy breathing, ragged breathing, shaky breath, sharp inhale, whimpering, gasping, purring, low and commanding, possessive, hungry, rough, growling, low growl, husky whisper, teasing whisper, taunting, mocking, coaxing, praising, lazy drawl, dark chuckle';

function tagRule(key, empty) {
    const intimate = getSettings().adultSfx;
    if (!v4Tags()) {
        return `- ${key}: ONE short English delivery tag for voice acting, describing HOW the line is said: e.g. soft, warm, calm, firm, serious, irritated, amused, teasing, hesitant, nervous, sad, wistful, tired, sleepy, groggy, deadpan, sarcastic, cold, flustered, excited, laughing, scoffing, sighing, groaning, yawning, whispering, angry, shouting, crying, pleading.${intimate ? ` In intimate scenes between adults only, also: ${INTIMATE_DELIVERY}.` : ''} ${empty}`;
    }
    return [
        `- ${key}: a short English delivery tag for voice acting, describing HOW the line is said. Usually ONE word for the feeling. Add a second part after a comma ONLY when the text clearly shows both a feeling and a manner of speaking, e.g. "anxious, whispering", "playful, softly", "bitter, slowly". Never put two feelings, or two parts that pull against each other, in one tag. ${empty}`,
        '  feelings: soft, warm, tender, loving, passionate, calm, peaceful, content, happy, cheerful, delighted, ecstatic, cute, reassuring, sympathetic, firm, serious, deadpan, dismissive, irritated, annoyed, frustrated, stressed, furious, amused, teasing, playful, mischievous, sheepish, hesitant, cautious, uneasy, nervous, anxious, vulnerable, threatened, alarmed, panicking, desperate, sad, subdued, tearful, wistful, despairing, tired, sleepy, drowsy, groggy, bored, distant, sarcastic, cold, bitter, flustered, confused, surprised, shocked, impressed, curious, questioning, thoughtful, proud, excited, amazed, hopeful, optimistic, trusting, intrigued, puzzled, in disbelief, smug, triumphant, powerful, startled, jittery, frazzled, let down, critical, disgusted, repelled, aggressive, angry, appalled, scared, pleading',
        '  manners: whispering, softly, quietly, low, hushed, barely audible, mumbling, shouting, screaming, booming, threatening, dramatically, slowly, rushed, speedy, snappy, drawn out, short pause, long pause, laughing, laughs harder, cracking up, chuckles, giggles, snorts, scoffs, stifling laughter, sighing, frustrated sigh, groans, tsk, hums, yawns, coughs, lip smack, swallows, gulps, sniffles, exhales sharply, inhales deeply, gasps, happy gasp, clears throat, crying, sobbing, starts crying',
        ...(intimate ? [`  intimate (only in intimate scenes between adults, where the narration shows desire, pleasure or tension): ${INTIMATE_DELIVERY}`] : []),
    ].join('\n');
}

function isPresetModel(id) {
    return MODELS.some(m => m.id === id);
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function hashString(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) {
        h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
}

function cleanMessageText(text) {
    if (!text) return '';
    return String(text)
        .replace(/```[\s\S]*?```/g, ' ')          // code blocks
        .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\/?(?:v|sfx)\b[^>]*>/gi, '')    // voice tags vanish without a trace (same text before and after they're stripped)
        .replace(/<[^>]+>/g, ' ')                  // html tags
        .replace(/[ \t]+/g, ' ')
        .trim();
}

/** Translation currently shown on screen (LLM Translator → display_text, Mirror Translator → its own data). */
function getShownTranslation(message) {
    const mirror = message?.extra?.mirror_translator;
    if (mirror && typeof mirror === 'object' && mirror.showing === 'translation' && mirror.source === message.mes && mirror.display) {
        return mirror.display;
    }
    return message?.extra?.display_text || '';
}

/** LLM Translator's side-by-side mode puts both languages in display_text as paired spans. */
function bilingualParts(displayText) {
    const grab = cls => [...String(displayText ?? '').matchAll(new RegExp(`<span class="${cls}[^"]*">([\\s\\S]*?)</span>`, 'g'))].map(m => m[1]);
    const trans = grab('translated_text');
    const orig = grab('original_text');
    return trans.length && trans.length === orig.length ? { trans, orig } : null;
}

/** Text the voices are based on: what's on screen (translation), or the original message. */
function getMessageText(message) {
    const s = getSettings();
    const shown = getShownTranslation(message);
    const pairs = bilingualParts(shown);
    const translated = pairs ? pairs.trans.join('\n') : shown;
    if (s.voiceLang === 'display' && translated) return cleanMessageText(translated);
    return cleanMessageText(message?.mes ?? '');
}

/** Per-character temperament (cast row) → hint for the classifier's delivery tags. */
const TEMPERS = {
    calm: { label: '차분함', range: 2, hint: 'calm and composed; keeps emotions restrained, rarely raises their voice — even when upset, sounds firm or cold rather than shouting' },
    hot: { label: '다혈질', range: 5, hint: 'hot-tempered and expressive; reacts strongly, raises their voice easily' },
    cold: { label: '냉정·무뚝뚝', range: 1, hint: 'cool and blunt; flat, understated delivery with little visible emotion' },
    gentle: { label: '다정함', range: 2, hint: 'gentle and warm; soft, kind delivery, rarely harsh' },
    cheerful: { label: '밝음', range: 4, hint: 'cheerful and lively; upbeat, energetic delivery' },
    shy: { label: '소심·수줍음', range: 2, hint: 'shy and timid; hesitant, quiet delivery, often nervous or flustered' },
    playful: { label: '장난스러움', range: 3, hint: 'playful and teasing; light, mischievous delivery' },
};

/** 감정 폭 1~5: how far up the emotion ladders a character may go. */
const RANGE_LABELS = { 1: '아주 절제', 2: '절제', 3: '보통', 4: '풍부', 5: '격정적' };
const GLOBAL_RANGE = { subtle: 2, natural: 3, strong: 5 };

const EMOTION_LADDERS = [
    'Emotion ladders (step 1 → 5). Pick the tag from the step that fits the moment, but NEVER above the speaker\'s emotional range:',
    '  anger:   calm/flat → firm → irritated → angry → furious/shouting',
    '  sadness: wistful → subdued → sad → tearful → crying/sobbing',
    '  joy:     warm → amused → cheerful → excited/laughing → ecstatic',
    '  fear:    uneasy → hesitant → nervous → scared → panicking/screaming',
    '  surprise: curious → surprised → startled → shocked → gasps',
    '  affection: soft → warm → tender → loving → passionate',
    'Example: with range 2, even a furious moment is voiced as "firm" (anger step 2) — the voice rises only a little; with range 5 it can be "shouting".',
    'Ordinary lines without a clear emotion keep an empty tag.',
].join('\n');

/** A character's emotional range: cast row setting → temperament default → global setting. */
function rangeFor(entry) {
    return rangeInfo(entry).range;
}

function rangeInfo(entry) {
    const r = Number(entry?.range);
    if (r >= 1 && r <= 5) return { range: r, own: true };
    if (TEMPERS[entry?.temper]?.range) return { range: TEMPERS[entry.temper].range, own: true };
    const level = getSettings().emotionLevel;
    return { range: GLOBAL_RANGE[level] ?? 3, own: level !== 'natural' };
}

/** Emotion words from the ladders — only these get softened/strengthened. */
const EMOTION_WORDS = new Set(['firm', 'irritated', 'angry', 'furious', 'shouting', 'stern', 'annoyed', 'wistful', 'subdued', 'sad', 'tearful',
    'crying', 'sobbing', 'warm', 'amused', 'cheerful', 'laughing', 'ecstatic', 'excited', 'uneasy', 'hesitant', 'nervous', 'scared',
    'anxious', 'stressed', 'mad', 'aggressive', 'amazed', 'playful', 'proud', 'desperate', 'despairing', 'vulnerable', 'threatened',
    'panicked', 'panicking', 'screaming', 'surprised', 'startled', 'shocked', 'tender', 'loving', 'passionate', 'frustrated', 'upset', 'cold', 'bitter', 'disgusted', 'repelled', 'triumphant', 'jittery', 'frazzled', 'smug']);

/**
 * The tag alone makes v3/v4 act it out fully — so a restrained character's tag is softened in words
 * ("slightly irritated"), and the voice is made steadier (higher stability).
 */
function shapeTag(tag, line) {
    const t = String(tag ?? '').trim();
    if (!t || line?.type === 'sfx') return t;
    const entry = findCastEntry(line?.speaker);
    const { range, own } = rangeInfo(entry);
    // a two-part tag ("anxious, whispering"): the feeling is shaped, the manner stays as it is
    const cut = t.indexOf(',');
    const feel = (cut < 0 ? t : t.slice(0, cut)).trim();
    const rest = cut < 0 ? '' : t.slice(cut + 1).trim();
    if (!own || !EMOTION_WORDS.has(feel.toLowerCase())) return t;
    const tail = rest ? `, ${rest}` : '';
    if (range <= 1) return `faintly ${feel}, holding it back${tail}`;
    if (range === 2) return `slightly ${feel}, restrained${tail}`;
    if (range >= 5) return `very ${feel}${tail}`;
    return t;
}

/** Stability offset from the emotional range (only when the character/global setting asks for it). */
function rangeStability(entry, base) {
    const { range, own } = rangeInfo(entry);
    if (!own) return base;
    const map = { 1: 0.95, 2: 0.8, 3: base, 4: Math.max(0, base - 0.15), 5: Math.max(0, base - 0.3) };
    return range === 1 || range === 2 ? Math.max(base, map[range]) : map[range];
}

/**
 * How strongly a line may be acted, and how it follows from the lines before it.
 * Without this the classifier tags each line on its own and a calm talk suddenly gets one shouted line.
 */
function actingFlowRules() {
    const base = '- Match the intensity actually written in the text — do not exaggerate. When unsure between two steps, pick the lower one.';
    // "…, she said coldly" must not be read from the words in the quote alone ("don't make me angry" → angry)
    const stated = '- When the narration says HOW a line is said — "said coldly", "replied flatly", "murmured", "with a smile", "without raising his voice", in any language — that stated manner IS the tag, even when the words of the line sound like another emotion. "Don\u2019t make me angry," she said coldly → cold (not angry). Read the sentence before and after the quote for this before looking at the quote itself.';
    // intimate scenes: the restraint below is about anger and tears, not desire — and one tag on every line is no acting at all
    const heat = getSettings().adultSfx
        ? ['- Intimate scenes between adults: tag what each line DOES (commanding, teasing, taunting, praising, coaxing, pleading, losing control) with the intimate list, and let the heat build as the scene does. A speaker must not get the same tag on every line — "cold", "calm" or "firm" all the way through is wrong even for a composed character: keep their composure in the choice (low and commanding, lazy drawl, dark chuckle, husky whisper) and change it from line to line. The limits on strong tags below are about anger, shouting and crying, not about desire.']
        : [];
    if (getSettings().emotionLevel === 'strong') return [base, stated, ...heat];
    return [
        base,
        stated,
        ...heat,
        '- Subtext over literal words: tag the speaker\u2019s actual attitude as the narration and the scene show it, not the surface words (a playful threat or banter is teasing or amused, not angry).',
        '- Speaker-only cues: base the tag on the current speaker\u2019s own actions and tone. Never carry another character\u2019s emotion from nearby narration over to them.',
        '- Read the whole scene first, then tag. Escalate smoothly: a speaker\u2019s intensity moves at most ONE step up from their previous line. Jump further only when the narration or the line itself shows a sudden break (e.g. "she snapped", "he roared", "burst into tears", something slammed, ALL CAPS, several exclamation marks in a row). Coming down is free: when the talk settles into plain, ordinary lines, go straight back to an empty tag or step 1.',
        '- A single "!", a short command, a sharp word or a strong opinion is emphasis, not shouting. Such lines are at most firm, irritated or cheerful — or have no tag at all.',
        '- Step 4–5 tags (angry, furious, shouting, screaming, sobbing, panicking, excited, ecstatic and the like) are rare. Use one only when the text explicitly shows that level, and go back down on the following lines unless the outburst clearly continues. In a calm conversation most lines have an empty tag or a step 1–2 tag.',
    ];
}

const EMOTION_RULES = {
    subtle: '- Keep the acting SUBTLE. Prefer mild, understated tags (e.g. irritated, firm, wistful, amused, soft, hesitant, warm, serious) and leave "tag" empty for ordinary lines. Use intense tags (shouting, furious, sobbing, screaming) ONLY when the text explicitly shows it (e.g. "she yelled", ALL CAPS, multiple exclamation marks).',
    natural: '- Match the intensity actually written in the text — do not exaggerate. When unsure between two tags, pick the milder one (e.g. irritated instead of angry, firm instead of stern, amused instead of laughing). Ordinary lines can have an empty tag.',
    strong: '- Act it out expressively: choose vivid, emotional tags that make the delivery dramatic.',
};

const VOICE_LANG_LABELS = { display: '화면에 보이는 대로', original: '원문 그대로', translate: 'AI 번역' };

function voiceLangLabel() {
    const s = getSettings();
    return s.voiceLang === 'translate' ? `AI 번역 → ${s.translateTo || 'English'}` : VOICE_LANG_LABELS[s.voiceLang];
}

/** Each language mode keeps its own script per message, so switching back and forth costs nothing. */
function variantKey() {
    const s = getSettings();
    return s.voiceLang === 'translate' ? `tr:${String(s.translateTo || 'English').trim().toLowerCase()}` : s.voiceLang;
}

function getStoredEntry(message) {
    const root = message?.extra?.[MODULE_NAME];
    if (!root) return null;
    if (root.variants?.[variantKey()]) return root.variants[variantKey()];
    if (Array.isArray(root.script) && !root.variants) return root; // pre-1.6 data (validated by hash)
    return null;
}

const SCRIPT_HISTORY_MAX = 3; // older scripts kept per message (and voice language)

function setStoredEntry(message, entry, { keepOld = false } = {}) {
    setTimeout(markAllScriptButtons, 0); // 📜 brightens once a script exists
    message.extra = message.extra ?? {};
    const root = (message.extra[MODULE_NAME] ??= {});
    // 📚 the script being replaced (message edited / re-classified) is kept as an older version — only if it had voices
    const prev = getStoredEntry(message);
    if (keepOld && Array.isArray(prev?.script) && prev.script.some(l => l?.audioKey)) {
        root.history ??= {};
        const list = (root.history[variantKey()] ??= []);
        const sig = JSON.stringify(prev.script.map(l => [l?.text, l?.audioKey]));
        if (!list.some(h => JSON.stringify((h.script ?? []).map(l => [l?.text, l?.audioKey])) === sig)) {
            list.unshift({ at: Date.now(), textHash: prev.textHash ?? null, script: prev.script });
            list.length = Math.min(list.length, SCRIPT_HISTORY_MAX);
        }
    }
    if (Array.isArray(root.script) && !root.variants) {
        // migrate pre-1.6 single script into the 'display' slot
        root.variants = { display: { hash: root.hash, textHash: root.textHash, script: root.script, edited: root.edited } };
    }
    root.variants ??= {};
    delete root.script; delete root.hash; delete root.textHash; delete root.edited;
    if (entry && !entry.quoteHash) entry.quoteHash = quoteSig(getMessageText(message));
    root.variants[variantKey()] = entry;
}

/**
 * The spoken part of a message: its quoted (and *starred*) pieces, letters and numbers only.
 * Another extension that later fixes paragraphs, spacing or the narration leaves this the same,
 * so the script made before still fits and the message isn't classified again.
 */
function quoteSig(text) {
    const pieces = quoteSegments(text, { stars: true }).map(q => q.text.replace(/[^\p{L}\p{N}]/gu, ''));
    return pieces.length ? hashString(pieces.join('|')) : '';
}

/** The message changed since its script was made, but not a word of what is spoken → the script still fits. */
function scriptStillFits(entry, text) {
    return !!entry?.quoteHash && !!text && entry.quoteHash === quoteSig(text);
}

/** 📚 The current scripts this message has in the other voice languages (read-only in the editor). */
function getOtherLangScripts(message) {
    const variants = message?.extra?.[MODULE_NAME]?.variants;
    if (!variants || typeof variants !== 'object') return [];
    const order = ['display', 'original'];
    const keys = Object.keys(variants)
        .filter(k => k !== variantKey() && Array.isArray(variants[k]?.script) && variants[k].script.length)
        .sort((a, b) => (order.includes(a) ? order.indexOf(a) : 9) - (order.includes(b) ? order.indexOf(b) : 9) || a.localeCompare(b));
    const text = getMessageText(message);
    return keys.map((key) => {
        const entry = variants[key];
        let label = VOICE_LANG_LABELS[key] ?? key;
        if (key.startsWith('tr:')) {
            const lang = key.slice(3);
            label = `AI 번역 → ${lang.charAt(0).toUpperCase()}${lang.slice(1)}`;
        }
        return { key, label, entry, stale: !!(entry.textHash && text && entry.textHash !== hashString(text)) };
    });
}

/** Older scripts of this message (newest first) for the current voice language. */
function getScriptHistory(message) {
    const list = message?.extra?.[MODULE_NAME]?.history?.[variantKey()];
    return Array.isArray(list) ? list.filter(h => Array.isArray(h?.script)) : [];
}

function normName(str) {
    return String(str ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

// ---------------------------------------------------------------------------
// Per-bot cast
// ---------------------------------------------------------------------------

/** The bot (character card or group) of the open chat, or null when no chat is open. */
function currentBot() {
    const ctx = SillyTavern.getContext();
    if (ctx.groupId) {
        const g = ctx.groups?.find(x => x.id === ctx.groupId);
        if (!g) return null;
        const members = (g.members ?? []).map(a => ctx.characters?.find(c => c.avatar === a)?.name).filter(Boolean);
        return { key: `group:${g.id}`, name: g.name || '그룹', members };
    }
    if (ctx.characterId !== undefined && ctx.characterId !== null && ctx.characterId !== '') {
        const c = ctx.characters?.[ctx.characterId];
        if (c) return { key: `char:${c.avatar}`, name: c.name, members: [c.name] };
    }
    return null;
}

function getBotCast(create = false) {
    const s = getSettings();
    const bot = currentBot();
    if (!bot) return null;
    if (!Array.isArray(s.castByBot[bot.key]) && create) s.castByBot[bot.key] = [];
    return s.castByBot[bot.key] ?? null;
}

/** Bot cast first (more specific), then the shared cast. */
/** Every cast row gets an id that never changes (renaming keeps it) — other extensions link to it. */
function newCastId() {
    return 'mc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function ensureCastIds(s) {
    const seen = new Set();
    let changed = false;
    const fix = (list) => {
        if (!Array.isArray(list)) return;
        for (const e of list) {
            if (!e || typeof e !== 'object') continue;
            if (!e.id || seen.has(e.id)) { e.id = newCastId(); changed = true; } // missing or copied → a fresh one
            seen.add(e.id);
        }
    };
    fix(s.cast);
    for (const list of Object.values(s.castByBot ?? {})) fix(list);
    return changed;
}

function allCastEntries() {
    return [...(getBotCast() ?? []), ...getSettings().cast];
}

function entryNames(entry, userName) {
    const u = normName(userName);
    return String(entry.names ?? '').split(',').map(normName).filter(Boolean)
        .map(n => (n === '{{user}}' ? u : n));
}

/** Like the built-in TTS: make sure the open chat's characters and the persona have a row. */
function ensureBotCast() {
    const bot = currentBot();
    if (!bot) return;
    const userName = SillyTavern.getContext().name1;
    const s = getSettings();
    const list = getBotCast(true);
    // names already auto-added once for this bot — never re-added, so deleting/renaming a row sticks
    const seen = (s.castAutoSeen[bot.key] ??= []);
    const known = name => allCastEntries().some(e => entryNames(e, userName).includes(normName(name)));
    let changed = false;
    for (const name of bot.members) {
        if (!name || seen.includes(normName(name))) continue;
        seen.push(normName(name));
        changed = true;
        if (!known(name)) list.push({ names: name, gender: 'u', voiceId: '' });
    }
    // The persona row: ST may switch to the bot's linked persona a moment after the chat opens,
    // so an auto-added persona row that has no voice yet follows the current persona.
    const autoUser = [...list].reverse().find(e => e.autoUser);
    const untouched = autoUser && !autoUser.voiceId && normName(autoUser.names) === normName(autoUser.autoUser);
    if (userName && untouched && normName(autoUser.names) !== normName(userName)) {
        if (known(userName)) list.splice(list.indexOf(autoUser), 1);
        else { autoUser.names = userName; autoUser.autoUser = userName; }
        if (!seen.includes(normName(userName))) seen.push(normName(userName));
        changed = true;
    } else if (userName && !seen.includes(normName(userName))) {
        seen.push(normName(userName));
        changed = true;
        if (!known(userName)) list.push({ names: userName, gender: 'u', voiceId: '', autoUser: userName });
    }
    if (changed) save();
}

// ---------------------------------------------------------------------------
// Classifier (separate LLM call)
// ---------------------------------------------------------------------------

/**
 * The user's character in this part of the chat: the name on the user's own messages
 * (the selected persona can differ from the one the chat was written with).
 */
function userNameFor(messageId) {
    const ctx = SillyTavern.getContext();
    const chat = ctx.chat ?? [];
    if (Number.isInteger(messageId)) {
        for (let j = Math.min(messageId, chat.length - 1); j >= 0; j--) {
            if (chat[j]?.is_user && chat[j].name) return chat[j].name;
        }
        for (let j = messageId + 1; j < chat.length; j++) {
            if (chat[j]?.is_user && chat[j].name) return chat[j].name;
        }
    }
    return ctx.name1 || 'User';
}

function buildClassifierPrompt(text, prevText, userNameOverride = null) {
    const s = getSettings();
    const ctx = SillyTavern.getContext();
    const userName = userNameOverride || ctx.name1 || 'User';
    const known = knownCharactersList(userName);
    return buildClassifierPromptFrom(known, userName, text, prevText);
}

function knownCharactersList(userName) {
    const ctx = SillyTavern.getContext();
    const charName = ctx.name2 || '';
    const known = [];
    known.push(`- ${userName} (the user's own character)`);
    if (charName && charName !== userName) known.push(`- ${charName} (main character of this chat)`);
    if (ctx.groupId) {
        const group = ctx.groups?.find(g => g.id === ctx.groupId);
        for (const avatar of group?.members ?? []) {
            const c = ctx.characters?.find(ch => ch.avatar === avatar);
            if (c?.name && c.name !== charName) known.push(`- ${c.name}`);
        }
    }
    for (const entry of allCastEntries()) {
        const names = String(entry.names ?? '').split(',').map(n => n.trim()).filter(Boolean)
            .map(n => (n.toLowerCase() === '{{user}}' ? userName : n));
        if (!names.length) continue;
        const g = entry.gender === 'm' ? 'male' : entry.gender === 'f' ? 'female' : 'unknown gender';
        const extra = [`emotional range: ${rangeFor(entry)}/5`];
        if (TEMPERS[entry.temper]) extra.push(`temperament: ${TEMPERS[entry.temper].hint}`);
        if (String(entry.actingNote ?? '').trim()) extra.push(`acting note: ${String(entry.actingNote).trim()}`);
        known.push(`- ${names[0]}${names.length > 1 ? ` (aliases: ${names.slice(1).join(', ')})` : ''} — ${g}${extra.length ? `; ${extra.join('; ')}` : ''}`);
    }
    return known;
}

const ADULT_SFX_RULE = '- Adult scenes (all characters adults): ALSO add sound entries for intimate sounds the narration describes — e.g. kissing, wet sounds, sucking, licking, thrusting, bed creaking, heavy breathing, rustling sheets. Use plain short English tags (kiss, wet squelch, slurp, thrusting, bed creak, panting). These may be soft; do not skip them. For a sound a character makes with their voice or breath, name it precisely and vary it as the scene builds instead of repeating one word: soft moan, stifled moan, moan, low groan, grunt, panting, heavy breathing, ragged breathing, shaky breath, sharp gasp, whimper.';
function sfxLimit() {
    return getSettings().adultSfx ? 8 : 3;
}

/** Background music lives with the own sounds but has its own list (🎵 배경음악): one piece plays at a time, by the scene's mood. */
function isMusicEntry(c) {
    return !!c?.id && c.music === true;
}

const musicWords = t => String(t ?? '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).join(' ');

/** "[music: tense chase strings, ongoing]" → "tense chase strings": music asked for by description, not by a name from the list. */
function autoMusicOf(line) {
    if (line?.type !== 'sfx') return '';
    const m = /^\s*(?:music|bgm)\s*:\s*(.+)$/i.exec(parseSfx(line.text).name);
    return m ? musicWords(m[1]).split(' ').slice(0, 8).join(' ') : '';
}

/** The piece in the list made for this description (or carrying it as its mood name). */
function findMusicFor(desc) {
    const want = musicWords(desc);
    if (!want) return null;
    const adultOn = !!getSettings().adultSfx;
    return (getSettings().customSfx ?? []).find(c => isMusicEntry(c) && (adultOn || !c.adult)
        && [musicWords(c.prompt), musicWords(c.words), musicWords(c.words).replace(/ music$/, '')].includes(want)) ?? null;
}

/** New music may be made for a scene: the option is on, the plugin can do it, and today's allowance is not used up. */
function autoMusicAllowed() {
    const s = getSettings();
    if (s.bgm === false || !s.bgmAuto || !musicGenReady()) return false;
    const max = Number(s.bgmAutoMax) || 0;
    const [day, count] = Array.isArray(s.bgmAutoLog) ? s.bgmAutoLog : [0, 0];
    return !(max > 0 && day === today() && count >= max);
}

const autoMusicInflight = new Map(); // description -> Promise (two lines asking for the same piece pay once)

/** The piece for a description: from the list, or made now, turned into a loop and added to the list. */
function ensureAutoMusic(desc, opts = {}) {
    const hit = () => {
        const e = findMusicFor(desc);
        return e ? SFX_KEY_PREFIX + CUSTOM_SFX_PREFIX + e.id : '';
    };
    const ready = async (key) => ({ url: await getCachedAudio(key), key });
    if (hit()) return ready(hit());
    if (autoMusicInflight.has(desc)) return autoMusicInflight.get(desc);
    const p = (async () => {
        const s = getSettings();
        const made = await synthesizeInner(musicGenText({ text: desc, secs: s.bgmSeconds }), MUSICGEN_VOICE, opts);
        await saveMusicEntry(await (await fetch(made.url)).blob(), desc, { prompt: desc });
        const [day, count] = Array.isArray(s.bgmAutoLog) ? s.bgmAutoLog : [0, 0];
        s.bgmAutoLog = day === today() ? [day, count + 1] : [today(), 1];
        save();
        return ready(hit());
    })();
    autoMusicInflight.set(desc, p);
    p.finally(() => autoMusicInflight.delete(desc)).catch(() => {});
    return p;
}

function musicBedNames() {
    const adultOn = !!getSettings().adultSfx;
    return (getSettings().customSfx ?? [])
        .filter(c => isMusicEntry(c) && (adultOn || !c.adult))
        .map(c => String(c.words || c.name || '').split(',')[0].trim().replace(/^~/, ''))
        .filter(Boolean);
}

function isMusicKey(key) {
    const id = customSfxIdFromKey(key);
    return !!id && (getSettings().customSfx ?? []).some(c => String(c.id) === String(id) && isMusicEntry(c));
}

/** A sound line that would play one of the music beds. */
function isMusicTag(text) {
    if (autoMusicOf({ type: 'sfx', text: String(text ?? '') })) return true;
    const local = localSfxFor({ type: 'sfx', text: String(text ?? '') });
    return !!local && isMusicKey(SFX_KEY_PREFIX + local);
}

function bedLevel(key) {
    if (!isMusicKey(key)) return 0.3;
    const v = Number(getSettings().bgmVolume);
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.25;
}

/** Names of the user's 🔁 sounds (they repeat until told to stop) — the classifier is told which ones those are. */
function loopSfxNames() {
    const adultOn = !!getSettings().adultSfx;
    return (getSettings().customSfx ?? [])
        .filter(c => c?.id && c.loop && !isMusicEntry(c) && (adultOn || !c.adult) && sfxPackOn(c))
        .map(c => String(c.words || c.name || '').split(',')[0].trim().replace(/^~/, ''))
        .filter(Boolean);
}

/**
 * How a sound tag carries what the narration says about the sound (count, loudness, how long, when it ends).
 * `form` shows the tag the way this prompt writes it: "[knock, x3]" (JSON), "knock, x3" (fast lines), or inside n="…".
 */
/** What the classifier is told about background music: the pieces there are, and whether it may ask for a new one. */
function musicRules(tag) {
    if (getSettings().bgm === false) return [];
    const names = musicBedNames();
    const fresh = autoMusicAllowed();
    if (!names.length && !fresh) return [];
    const first = names[0] ?? 'calm morning music';
    // a piece in the list is not a default: with one piece made, every scene would get it
    const have = names.length
        ? `these tags are music beds, not sounds from the story: ${names.join(', ')}. Use one ONLY when it truly fits the mood of THIS message — then put it as the very first sound of the script, written like ${tag(`${first}, ongoing`)}. Keep the same one while the mood stays the same. A listed piece is never a default: when the mood of the scene is different from every listed piece, use none of them.`
        : 'there are no music beds yet.';
    const off = `write ${tag('stop: music')} as the very first sound, so the music from before fades out`;
    const make = fresh
        ? ` ${names.length ? 'When none of them fits' : 'When the scene has a clear mood'}, ask for a new piece instead, as the very first sound: ${tag('music: MOOD, ongoing')} where MOOD is 2 to 4 plain English words for mood and instruments (e.g. ${tag('music: tense chase strings, ongoing')}, ${tag('music: sad slow piano, ongoing')}). No names of artists, songs or works. A made piece costs money and joins the list, so ask only when the scene has a strong mood of its own${names.length ? '; when it has not and no listed piece fits, ' + off : ''}.`
        : (names.length ? ` When none of them fits, ${off}.` : '');
    return [`- Background music: ${have}${make} Music does not count toward the sound limit. It keeps playing from message to message by itself and is ended only by ${tag('stop: music')}.`];
}

function sfxContextRules(form) {
    const loops = loopSfxNames();
    const tag = t => form.replace('%', t);
    return [
        ...(getSettings().sfxGenerate === false ? ['- Use ONLY sound tags from the list above (extras after a comma are fine). If no listed sound fits, add no sound for it.'] : []),
        `- Sound extras — ONLY when the narration says so, added after a comma: a count stated for THAT sound ("knocked three times" → ${tag('knock, x3')}, at most x4); "soft" for a distant, faint or muffled sound and "loud" for a violent one (${tag('thunder, soft')}); seconds for a sound that clearly keeps going for a while ("typed for a while" → ${tag('typing, 4s')}, 2 to 8); "ongoing" for a steady background sound that continues through the scene and past this message (rain, a crackling fire, a running engine → ${tag('rain, ongoing')}); "fast" or "slow" for the pace of a repeating sound when the narration says it speeds up or slows down (${tag('bed creak, fast')}). No extras by default; never stretch a single impact into a long sound.`,
        `- When a sound that was going on clearly ENDS in the narration — the action stops, they pull apart, the scene or place changes, time skips, the rain lets up — add the sound ${tag('stop')} at that point (or ${tag('stop: rain')} to end only that one). This applies to "ongoing" sounds, also ones from the previous message${loops.length ? `, and to these sounds, which repeat until stopped: ${loops.join(', ')}` : ''}. It does not count toward the limit. If such a sound simply continues to the end of the message, add nothing.`,
        '- Never add a sound for something that does not actually happen: negations ("did not slam the door"), wishes, plans, possibilities, comparisons, metaphors, memories, or sounds that are only mentioned in dialogue.',
        `- Name the thing that MAKES the sound first; add where it happens only when that changes how it sounds, after "on" / "in" / "across": ${tag('footsteps on wooden floor')}, ${tag('footsteps in the rain')}, ${tag('knock on the window')}. The place or weather never replaces the sound itself: walking in the rain is ${tag('footsteps in the rain')}, not ${tag('rain')}.`,
        `- For a sound that a character's own body or voice makes (breathing, panting, a moan, a gasp, a sigh, swallowing), say who makes it after a comma as "by Name", with the name exactly as in the known characters list: ${tag('panting, by Name')}. Sounds of objects and surroundings never get "by".`,
        ...musicRules(tag),
    ];
}

function buildClassifierPromptFrom(known, userName, text, prevText) {
    const s = getSettings();

    const translating = s.voiceLang === 'translate';
    const targetLang = String(s.translateTo || 'English').trim() || 'English';

    const thoughtRule = s.includeThoughts
        ? `- Inner thoughts are usually written inside *asterisks*, BUT asterisks are also used for narration. Extract asterisk text ONLY when it is clearly a character's internal monologue (first-person thinking), never descriptions of actions, scenery, or third-person narration. Mark these with "type":"thought".`
        : '- Do NOT extract inner thoughts. Extract spoken dialogue only.';

    const system = [
        'You are a voice-acting script extractor for a text-to-speech engine.',
        'Read a roleplay message and extract ONLY spoken dialogue lines' + (s.includeThoughts ? ' and inner thoughts' : '') + ', in the exact order they appear. Ignore all narration.',
        '',
        'Rules:',
        '- Spoken dialogue is usually inside quotes ("...", “...”, 「...」, 『...』). Mark these with "type":"speech".',
        thoughtRule,
        translating
            ? `- "orig": copy the line EXACTLY as written in the message, without the surrounding quotes or asterisks. Remove any narration that interrupts a line.\n- "text": translate "orig" into natural, spoken ${targetLang} that keeps the character's tone, speech style, and emotion (casual stays casual, rough stays rough). Translate the whole line faithfully; do not summarize, censor, or add lines.`
            : '- "text": copy the line EXACTLY as written, in its original language, without the surrounding quotes or asterisks. Never translate, summarize, censor, or add words. Remove any narration that interrupts a line.',
        `- "speaker": who says/thinks it. Use the exact name from the known characters list when it matches. The user's character is "${userName}" — in impersonation-style messages the user's character may also speak. Unnamed side characters get a short descriptive English label (e.g. "waiter", "old man"). Use "unknown" only if truly impossible to tell.`,
        '- "gender": "m", "f", or "u". Infer from names, pronouns, honorifics, and context. Use the gender given in the known characters list when available.',
        tagRule('"tag"', 'Use "" for neutral delivery.'),
        ...actingFlowRules(),
        `- Every speaker has an emotional range from 1 (very restrained) to 5 (very expressive). Characters in the known list show theirs; anyone else uses ${GLOBAL_RANGE[s.emotionLevel] ?? 3}/5.`,
        EMOTION_LADDERS,
        ...(s.sfxEnabled ? [
            `- Sound effects: when the NARRATION clearly describes a distinct, audible sound (e.g. a door creaking or slamming, footsteps, thunder rumbling, clapping, a dog barking, glass shattering, a loud knock, a gunshot), add a SEPARATE entry at the point where it happens: {"speaker":"SFX","gender":"u","type":"sfx","tag":"","text":"[door creaking]"}. "text" is ONE short English sound tag in square brackets. At most ${sfxLimit()} per message. Skip quiet or vague sounds, and never put sound tags inside dialogue lines.`,
            ...(s.adultSfx ? [ADULT_SFX_RULE] : []),
            ...sfxBlockRule(),
            `- Prefer these sound tags when one fits: ${[...customSfxLibrary().flatMap(e => e.words.filter(w => !w.startsWith('~'))), SFX_TAG_HINT].join(', ')}.`,
            ...sfxContextRules('[%]'),
            ...(translating ? ['- Sound-effect entries are NEVER translated: their "text" stays the English sound tag in [brackets].'] : []),
        ] : []),
        '- Also follow each character\'s temperament and acting note (a calm character stays composed; a hot-tempered one reacts sooner and stronger, within their range).',
        '- Output ONLY a valid JSON array. No prose, no markdown, no code fences. Escape any double quote inside a string as \\". If there is nothing to extract, output [].',
        '',
        'Format:',
        translating
            ? '[{"speaker":"Name","gender":"f","type":"speech","tag":"","orig":"...","text":"..."},{"speaker":"Other","gender":"m","type":"speech","tag":"amused","orig":"...","text":"..."}]'
            : '[{"speaker":"Name","gender":"f","type":"speech","tag":"","text":"..."},{"speaker":"Other","gender":"m","type":"speech","tag":"amused","text":"..."}]',
    ];
    if (s.extraInstructions?.trim()) {
        system.push('', 'Additional instructions from the user:', s.extraInstructions.trim());
    }

    const user = [
        'Known characters:',
        known.join('\n'),
        '',
    ];
    if (prevText) {
        user.push('Previous message (CONTEXT ONLY — do not extract from it):', '<<<', prevText, '>>>', '');
    }
    user.push('Message to extract from:', '<<<', text, '>>>');

    return { system: system.join('\n'), user: user.join('\n') };
}

class ClassifierError extends Error {
    constructor(message, raw) {
        super(message);
        this.raw = raw;
    }
}

/** Pulls every complete top-level {...} object out of a (possibly truncated / messy) string. */
function salvageObjects(str) {
    const out = [];
    let depth = 0;
    let start = -1;
    let inString = false;
    let escaped = false;
    for (let i = 0; i < str.length; i++) {
        const c = str[i];
        if (inString) {
            if (escaped) escaped = false;
            else if (c === '\\') escaped = true;
            else if (c === '"') inString = false;
            continue;
        }
        if (c === '"') inString = true;
        else if (c === '{') {
            if (depth === 0) start = i;
            depth++;
        } else if (c === '}' && depth > 0) {
            depth--;
            if (depth === 0 && start !== -1) {
                try { out.push(JSON.parse(str.slice(start, i + 1))); } catch { /* skip broken object */ }
                start = -1;
            }
        }
    }
    return out;
}

function parseClassifierOutput(raw) {
    const cleaned = String(raw ?? '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .replace(/```(?:json)?/gi, '')
        .trim();

    if (!cleaned) {
        throw new ClassifierError('분류 AI가 빈 응답을 보냈어요. 검열에 걸렸거나 "최대 응답 토큰"이 부족했을 수 있어요 (생각하는 모델은 4096 이상 추천).', raw);
    }
    if (cleaned === '[]') return [];

    let arr = null;
    let partial = false;

    // 1) the normal case: one JSON array
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start !== -1 && end > start) {
        try {
            const parsed = JSON.parse(cleaned.slice(start, end + 1));
            if (Array.isArray(parsed)) arr = parsed;
        } catch { /* fall through */ }
    }
    // 2) an object wrapping the array, e.g. {"lines":[...]}
    if (!arr) {
        try {
            const obj = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
            const inner = obj && Object.values(obj).find(v => Array.isArray(v));
            if (inner) arr = inner;
        } catch { /* fall through */ }
    }
    // 3) truncated or messy output: keep whatever complete line objects exist
    if (!arr) {
        const objs = salvageObjects(cleaned).filter(o => typeof o?.text === 'string');
        if (objs.length) {
            arr = objs;
            partial = true;
        }
    }
    if (!arr) {
        throw new ClassifierError('분류 결과에서 대사 목록(JSON)을 찾지 못했어요.', raw);
    }
    if (partial) {
        toastr.warning('분류 결과가 중간에 잘려서 일부 대사만 읽어요. "최대 응답 토큰"을 늘려보세요.', 'MultiCast TTS');
    }

    return arr
        .filter(x => x && typeof x.text === 'string' && x.text.trim())
        .map(x => ({
            speaker: String(x.speaker ?? 'unknown').trim() || 'unknown',
            gender: ['m', 'f'].includes(String(x.gender).toLowerCase()) ? String(x.gender).toLowerCase() : 'u',
            type: x.type === 'thought' ? 'thought' : x.type === 'sfx' ? 'sfx' : 'speech',
            tag: String(x.tag ?? '').replace(/[[\]]/g, '').trim(),
            text: sfxEnglishText(x),
            ...(typeof x.orig === 'string' && x.orig.trim() ? { orig: x.orig.trim() } : {}),
        }));
}

/** Sound tags must stay English (so 내 효과음 / built-in sounds match) — if the AI translated one, use its original. */
function sfxEnglishText(x) {
    const t = String(x.text ?? '').trim();
    if (x.type !== 'sfx' || /[a-z]/i.test(t)) return t;
    const o = String(x.orig ?? '').trim();
    if (!/[a-z]/i.test(o)) return t;
    return o.startsWith('[') ? o : `[${o}]`;
}

async function runClassifier(text, prevText, userName = null) {
    try {
        return await runClassifierOnce(text, prevText, userName);
    } catch (e) {
        if (!(e instanceof ClassifierError)) throw e;
        // one automatic retry — models sometimes answer with prose or get cut off
        console.warn(LOG, 'classifier output unusable, retrying once. Raw output was:', e.raw);
        try {
            return await runClassifierOnce(text, prevText, userName);
        } catch (e2) {
            if (e2 instanceof ClassifierError) {
                console.warn(LOG, 'classifier failed twice. Raw output was:', e2.raw);
                const preview = String(e2.raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
                throw new Error(`${e2.message}${preview ? `\nAI 응답 앞부분: "${preview}…"` : ''}\n(전체 응답은 F12 콘솔에 있어요)`);
            }
            throw e2;
        }
    }
}

async function runClassifierOnce(text, prevText, userName = null) {
    const s = getSettings();
    const ctx = SillyTavern.getContext();
    const { system, user } = buildClassifierPrompt(text, prevText, userName);

    // never spin forever: if the classifier AI doesn't answer, give up with a clear message
    const timeoutSec = 90;
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`대사 분류 AI가 ${timeoutSec}초 동안 응답이 없어요. 연결 프로필이나 API 상태를 확인해 주세요.`)), timeoutSec * 1000);
    });
    try {
        return await Promise.race([classifierRequest(s, ctx, system, user), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

async function classifierRequest(s, ctx, system, user) {
    return parseClassifierOutput(await classifierRaw(s, ctx, system, user));
}

const CLASSIFIER_LIGHT = { reasoning_effort: 'min', temperature: 0.2 };
let classifierLightOk = true;

async function classifierRaw(s, ctx, system, user) {
    let raw;
    if (s.profileId) {
        const messages = [
            { role: 'system', content: system },
            { role: 'user', content: user },
        ];
        const maxTokens = Number(s.maxTokens) || 4096;
        // labelling lines needs no long thinking and no creativity: the profile's role-play preset stays as it is,
        // only this request goes out with the least thinking and a low temperature (much faster, steadier format)
        let result;
        if (classifierLightOk) {
            try {
                result = await ctx.ConnectionManagerRequestService.sendRequest(s.profileId, messages, maxTokens, undefined, CLASSIFIER_LIGHT);
            } catch (e) {
                // the API didn't take these settings → back to the profile as it is, from now on
                console.warn(LOG, 'light classify request refused, using the profile as it is', e);
                classifierLightOk = false;
            }
        }
        if (result === undefined) result = await ctx.ConnectionManagerRequestService.sendRequest(s.profileId, messages, maxTokens);
        raw = typeof result === 'string' ? result : result?.content;
    } else {
        raw = await ctx.generateRaw({
            systemPrompt: system,
            prompt: user,
            responseLength: Number(s.maxTokens) || 4096,
        });
    }
    console.debug(LOG, 'classifier raw output:', raw);
    return raw;
}

// ---------------------------------------------------------------------------
// Quotes found locally — used by 1인 모드 (no AI) and 빠른 분류 (AI only labels them)
// ---------------------------------------------------------------------------

const QUOTE_RE = /"([^"\n]+)"|\u201C([^\u201D\n]+)\u201D|\u300C([^\u300D\n]+)\u300D|\u300E([^\u300F\n]+)\u300F/g;
const QUOTE_OR_STAR_RE = /"([^"\n]+)"|\u201C([^\u201D\n]+)\u201D|\u300C([^\u300D\n]+)\u300D|\u300E([^\u300F\n]+)\u300F|\*([^*\n]+)\*/g;

/**
 * Every quoted piece with letters in it, in order: { text, start, kind } (start = index of the opening mark).
 * With `stars`, *asterisk* pieces come too (kind 'star') — they may be inner thoughts or just narration.
 */
function quoteSegments(text, { stars = false } = {}) {
    const out = [];
    for (const m of String(text ?? '').matchAll(stars ? QUOTE_OR_STAR_RE : QUOTE_RE)) {
        const isStar = m[5] !== undefined;
        const inner = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? '').trim();
        if (!/\p{L}/u.test(inner)) continue;
        out.push({ text: inner, start: m.index, kind: isStar ? 'star' : 'quote' });
    }
    return out;
}

/** 1인 모드 is per bot. */
function soloOn() {
    const bot = currentBot();
    return !!(bot && getSettings().soloBots?.[bot.key]);
}

function setSolo(on) {
    const bot = currentBot();
    if (!bot) {
        toastr.info('캐릭터 채팅을 먼저 열어주세요.', 'MultiCast TTS');
        return;
    }
    const s = getSettings();
    s.soloBots ??= {};
    if (on) s.soloBots[bot.key] = true;
    else delete s.soloBots[bot.key];
    save();
    updateSoloUI();
    updateInlinePrompt();
    refreshLineButtons({ rebuild: true });
    toastr.info(on ? `${bot.name}: 1인 모드 켬 (분류 없이 바로 읽어요)` : `${bot.name}: 1인 모드 끔 (AI가 분류해요)`, 'MultiCast TTS', { timeOut: 2000 });
}

function updateSoloUI() {
    const on = soloOn();
    const bot = currentBot();
    $('#voice_cast_solo').prop('checked', on).prop('disabled', !bot);
    $('#voice_cast_solo_label').text(bot ? `이 깡통(${bot.name})은 1인 모드` : '이 깡통은 1인 모드 (채팅을 열면 고를 수 있어요)');
    $('#voice_cast_wand_solo_label').text(`MultiCast TTS: 1인 모드 ${on ? '켜짐' : '꺼짐'}`);
    setTimeout(syncSettingsDecor, 0);
}

/** 1인 모드: every quote belongs to whoever wrote the message — no AI call, no wait. */
function soloScript(message, messageId, text) {
    const ctx = SillyTavern.getContext();
    const speaker = message.is_user ? userNameFor(messageId) : (message.name || ctx.name2 || 'unknown');
    const g = findCastEntry(speaker)?.gender;
    const gender = g === 'm' || g === 'f' ? g : 'u';
    // 속마음 읽기 on → every *asterisk* piece is read too, as the speaker's inner voice (no AI to tell thoughts from actions)
    const stars = !!getSettings().includeThoughts;
    return quoteSegments(text, { stars }).map(q => ({ speaker, gender, type: q.kind === 'star' ? 'thought' : 'speech', tag: '', text: q.text }));
}

/** 빠른 분류: the message with ⟦n⟧ before every quote; the AI answers one short line per number. */
const BEAT_LETTERS = 'bcdefg';

function buildFastPrompt(text, segs, prevText, userName) {
    const s = getSettings();
    const known = knownCharactersList(userName);
    let marked = String(text);
    const beatsOn = sentenceTagsOn();
    let anyBeats = false;
    for (let i = segs.length - 1; i >= 0; i--) {
        // 문장마다 연기: a long quote also gets a mark where each later sentence begins (⟦3b⟧, ⟦3c⟧ …)
        if (beatsOn && segs[i].kind !== 'star') {
            const inner = marked.indexOf(segs[i].text, segs[i].start);
            const beats = inner >= 0 ? lineBeats(segs[i].text) : [0];
            for (let b = beats.length - 1; b >= 1; b--) {
                marked = marked.slice(0, inner + beats[b]) + `⟦${i + 1}${BEAT_LETTERS[b - 1]}⟧` + marked.slice(inner + beats[b]);
                anyBeats = true;
            }
        }
        marked = marked.slice(0, segs[i].start) + `⟦${i + 1}⟧` + marked.slice(segs[i].start);
    }
    const system = [
        'You label dialogue for a voice-acting text-to-speech engine.',
        s.includeThoughts
            ? 'In the message, every quoted line and every *asterisk* piece is marked with a number like ⟦3⟧. Use the narration around it to decide who says it and how.'
            : 'In the message, every quoted line is marked with a number like ⟦3⟧. Use the narration around it to decide who says it and how.',
        '',
        'For EACH number, output exactly one line:',
        'number|speaker|gender|tag',
        '',
        'Rules:',
        `- speaker: use the exact name from the known characters list when it matches. The user's character is "${userName}" — in impersonation-style messages the user's character may also speak. Unnamed side characters get a short descriptive English label (e.g. waiter, old man). Use unknown only if truly impossible to tell.`,
        '- gender: m, f, or u. Use the gender from the known characters list when available.',
        tagRule('tag', 'Leave it empty for neutral delivery.'),
        ...actingFlowRules(),
        `- Every speaker has an emotional range from 1 (very restrained) to 5 (very expressive). Characters in the known list show theirs; anyone else uses ${GLOBAL_RANGE[s.emotionLevel] ?? 3}/5.`,
        EMOTION_LADDERS,
        '- Also follow each character\'s temperament and acting note.',
        '- If a numbered quote is not spoken aloud (a quoted title, sign, or a word being mentioned), output: number|-',
        ...(anyBeats ? [
            '- Some long quotes have extra marks inside them, like ⟦3b⟧ or ⟦3c⟧, where a later sentence begins. The line for the number itself (3|speaker|gender|tag) sets how the quote STARTS. For a mark inside, add a line "3b|tag" — the mark and ONE tag, nothing else (no speaker name, no gender: the speaker never changes inside a quote) — in two cases only: (a) the delivery clearly changes at that sentence — a real shift of feeling, volume or pace that the text or narration shows (e.g. 3b|pleading, 3b|whispering, 3b|shouting); (b) the speaker makes a vocal sound right there — a sigh, a laugh, a cough, a gasp, a sniffle, clearing the throat — that the text or narration shows (e.g. 3b|sighing, 3b|coughs, 3b|chuckles). A sound can be combined with a feeling: 3b|sighing, tired. The tag after a mark is written exactly like the tag field above and picks from the SAME word lists (every feeling and every manner listed there is available here too — e.g. 3b|wistful, 3b|bitter, slowly, 3b|flustered, 3b|teasing, 3b|barely audible, 3b|voice trembling, 3b|laughs harder, 3b|scoffs, 3b|gasps, 3b|sniffles, 3b|clears throat, 3b|long pause), with the same emotional range per character. If neither applies, do not output that mark at all. Most marks need no line; never repeat the tag already in effect, and never invent a sound the text does not show.',
        ] : []),
        ...(s.includeThoughts ? [
            '- Numbered *asterisk* pieces are usually narration (actions, descriptions, scenery) → output: number|-',
            '- ONLY when an *asterisk* piece is clearly a character\'s inner thought (first-person thinking), output: number|speaker|gender|tag|thought',
        ] : []),
        ...(s.sfxEnabled ? [
            `- Sound effects: when the NARRATION clearly describes a distinct, audible sound (a door slamming, footsteps, thunder, glass shattering, a knock, a gunshot), add a line S|after|sound where "after" is the number of the quote it comes after (0 = before the first quote) and "sound" is ONE short English sound tag. At most ${sfxLimit()}. Skip quiet or vague sounds.`,
            ...(s.adultSfx ? [ADULT_SFX_RULE] : []),
            ...sfxBlockRule(),
            `- Prefer these sound tags when one fits: ${[...customSfxLibrary().flatMap(e => e.words.filter(w => !w.startsWith('~'))), SFX_TAG_HINT].join(', ')}.`,
            ...sfxContextRules('S|after|%'),
        ] : []),
        '- Output ONLY these lines. No prose, no JSON, no code fences.',
        '',
        'Example:',
        '1|Cliff|m|',
        '2|Edith|f|amused',
        ...(s.sfxEnabled ? ['S|2|door slam'] : []),
        '3|Cliff|m|irritated',
        '4|waiter|m|nervous',
        ...(anyBeats ? ['4c|pleading'] : []),
        '5|Edith|f|',
        ...(s.includeThoughts ? ['6|-', '7|Cliff|m|wistful|thought'] : []),
    ];
    if (s.extraInstructions?.trim()) {
        system.push('', 'Additional instructions from the user:', s.extraInstructions.trim());
    }
    const user = ['Known characters:', known.join('\n'), ''];
    if (prevText) user.push('Previous message (CONTEXT ONLY):', '<<<', prevText, '>>>', '');
    user.push('Message:', '<<<', marked, '>>>');
    return { system: system.join('\n'), user: user.join('\n') };
}

/** { parts: [...] } for a quote whose later sentences got their own cue ('' = keeps the delivery before it), or {}. */
function beatParts(seg, n, firstTag, beatTags, speaker = '') {
    if (!beatTags.size || seg.kind === 'star') return {};
    const count = lineBeats(seg.text).length - 1;
    if (count < 1) return {};
    let current = String(firstTag ?? '').trim().toLowerCase();
    const parts = [];
    for (let b = 0; b < count; b++) {
        let tag = beatTags.get(`${n}${BEAT_LETTERS[b]}`) ?? '';
        if (tag.toLowerCase() === String(speaker).trim().toLowerCase() || /^[mfu]$/i.test(tag)) tag = ''; // a name or a gender is not a cue
        const same = tag.toLowerCase() === current;
        parts.push(same ? '' : tag);
        if (tag) current = tag.toLowerCase();
    }
    return parts.some(Boolean) ? { parts } : {};
}

function parseFastOutput(raw, segs) {
    const cleaned = String(raw ?? '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .replace(/```[a-z]*/gi, '');
    const labels = new Map();
    const sfxAfter = new Map(); // quote number -> [sound tags]
    const beatTags = new Map(); // '3b' -> tag (문장마다 연기)
    for (const rawLine of cleaned.split('\n')) {
        const line = rawLine.trim().replace(/^[-*]\s*/, '');
        const sfx = /^S\s*\|\s*(\d+)\s*\|\s*(.+)$/i.exec(line);
        if (sfx) {
            const tag = sfx[2].replace(/[[\]|]/g, '').trim();
            if (tag) sfxAfter.set(Number(sfx[1]), [...(sfxAfter.get(Number(sfx[1])) ?? []), tag]);
            continue;
        }
        const beat = /^⟦?(\d+)([b-g])⟧?\s*\|(.*)$/i.exec(line);
        if (beat) {
            // "3b|tag" is asked for; a model that repeats the whole line ("3b|Name|m|tag") still means its last part
            const fields = beat[3].split('|').map(x => x.trim());
            const picked = fields.length >= 3 ? fields[2] : fields.length === 2 && /^[mfu]$/i.test(fields[0]) ? fields[1] : fields.length === 2 ? '' : fields[0];
            const tag = String(picked ?? '').replace(/[[\]]/g, '').trim();
            if (tag && tag !== '-') beatTags.set(`${Number(beat[1])}${beat[2].toLowerCase()}`, tag);
            continue;
        }
        const m = /^⟦?(\d+)⟧?\s*\|(.*)$/.exec(line);
        if (!m) continue;
        const n = Number(m[1]);
        if (n < 1 || n > segs.length || labels.has(n)) continue;
        const [speaker = '', gender = '', tag = '', kind = ''] = m[2].split('|').map(x => x.trim());
        labels.set(n, { speaker, gender: gender.toLowerCase(), tag: tag.replace(/[[\]]/g, ''), thought: /thought|생각/i.test(kind) });
    }
    // every spoken quote should be answered; asterisk narration may be skipped by the model
    const quoteNums = segs.map((seg, i) => (seg.kind === 'star' ? 0 : i + 1)).filter(Boolean);
    const answered = quoteNums.filter(n => labels.has(n)).length;
    if (quoteNums.length ? answered < Math.ceil(quoteNums.length / 2) : !labels.size && !sfxAfter.size && !/\|/.test(cleaned)) {
        throw new ClassifierError('빠른 분류 응답에서 번호를 충분히 찾지 못했어요.', raw);
    }
    const script = [];
    const pushSfx = (after) => {
        let left = sfxLimit();
        for (const tag of sfxAfter.get(after) ?? []) {
            if (!parseSfx(tag).stop && !isMusicTag(`[${tag}]`) && left-- <= 0) continue;
            script.push({ speaker: 'SFX', gender: 'u', type: 'sfx', tag: '', text: `[${tag}]` });
        }
    };
    pushSfx(0);
    segs.forEach((seg, i) => {
        const l = labels.get(i + 1);
        if (l && l.speaker && l.speaker !== '-') {
            script.push({
                speaker: l.speaker || 'unknown',
                gender: ['m', 'f'].includes(l.gender) ? l.gender : 'u',
                // a named *asterisk* piece can only be a thought (narration answers "-")
                type: l.thought || seg.kind === 'star' ? 'thought' : 'speech',
                tag: l.tag,
                text: seg.text,
                ...beatParts(seg, i + 1, l.tag, beatTags, l.speaker),
            });
        }
        pushSfx(i + 1);
    });
    return script;
}

// ---------------------------------------------------------------------------
// 🚀 기다림 없이 바로 듣기 (internal: inlineTags): the RP model writes <v n="Name" e="emotion">"line"</v>
// ---------------------------------------------------------------------------

const INLINE_PROMPT_KEY = 'voice_cast_inline_tags';

function inlineTagsActive() {
    const s = getSettings();
    return !!(s.enabled && s.inlineTags && !soloOn());
}

function inlineTagInstruction() {
    const s = getSettings();
    return [
        '[Voice tags for text-to-speech — follow silently]',
        'Wrap EVERY spoken line of dialogue in a voice tag, keeping the quotes inside it:',
        '<v n="Name" e="emotion">"the spoken line"</v>',
        '- n = the exact name of who speaks (unnamed side characters: a short English label like waiter).',
        ...inlineNameList(),
        `- e = ONE short English word for HOW it is said (e.g. calm, warm, teasing, nervous, irritated, angry, whispering, laughing${s.adultSfx ? `; in intimate scenes between adults also ${INTIMATE_DELIVERY}` : ''}); leave it empty when neutral.`,
        ...(s.includeThoughts ? ['- A character\'s inner thought written in *asterisks* gets t="1": <v n="Name" e="wistful" t="1">*the thought*</v>. Never tag narration or actions.'] : ['- Never tag narration, actions, or thoughts.']),
        ...(s.sfxEnabled ? [
            `- Where the narration describes a distinct audible sound (a door slam, footsteps, a gunshot, thunder …), put <sfx n="door slam"/> right at that spot — ONE short English sound tag. At most ${sfxLimit()} per reply.`,
            ...(s.adultSfx ? ['- In adult scenes (all characters adults), also mark intimate sounds the same way: kiss, wet squelch, slurp, lick, thrusting, bed creak, panting, sheets rustle.'] : []),
            ...(customSfxLibrary().length ? [`- Prefer these sound tags when one fits: ${customSfxLibrary().flatMap(e => e.words.filter(w => !w.startsWith('~'))).slice(0, 40).join(', ')}.`] : []),
            '- Name the thing that MAKES the sound first; add where it happens only when it changes the sound: <sfx n="footsteps on wooden floor"/>, <sfx n="footsteps in the rain"/> (never just "rain" for someone walking in it).',
            '- For a sound a character\'s own body or voice makes (breathing, panting, a moan, a gasp, a sigh), add who makes it after a comma as "by Name", using the same name as in n="…" of their quotes: <sfx n="panting, by Name"/>. Never for sounds of objects or surroundings.',
            `- Only when the narration says so, add after a comma inside n: a stated count (<sfx n="knock, x3"/>), or "soft" / "loud". When a background or repeating sound${loopSfxNames().length ? ` (${loopSfxNames().join(', ')})` : ''} clearly ends, put <sfx n="stop"/> there. No sound for things that do not actually happen.`,
        ] : []),
        ...inlineActingNotes(),
        '- One tag per quote. Write everything else exactly as you normally would. The tags are hidden from the reader; never mention them.',
    ].join('\n');
}

/** The names the voices are set up for, so n="…" matches the cast (no English/Korean spelling mix-ups). */
function inlineNameList() {
    const ctx = SillyTavern.getContext();
    const names = [];
    const add = n => { n = String(n ?? '').trim(); if (n && n.toLowerCase() !== '{{user}}' && !names.some(x => x.toLowerCase() === n.toLowerCase())) names.push(n); };
    add(ctx.name2);
    if (ctx.groupId) {
        const group = ctx.groups?.find(g => g.id === ctx.groupId);
        for (const avatar of group?.members ?? []) add(ctx.characters?.find(ch => ch.avatar === avatar)?.name);
    }
    for (const entry of allCastEntries()) add(String(entry.names ?? '').split(',')[0]);
    add(ctx.name1);
    if (!names.length) return [];
    return [`- For these characters write n EXACTLY as spelled here: ${names.slice(0, 30).join(', ')}.`];
}

/** The cast's temperament / acting notes, so the e="…" the RP model picks fits each character (like the classifier does). */
function inlineActingNotes() {
    const lines = [];
    for (const entry of allCastEntries()) {
        const name = String(entry.names ?? '').split(',').map(n => n.trim()).filter(Boolean)[0];
        if (!name || name.toLowerCase() === '{{user}}') continue;
        const bits = [];
        if (TEMPERS[entry.temper]) bits.push(`temperament: ${TEMPERS[entry.temper].hint}`);
        if (String(entry.actingNote ?? '').trim()) bits.push(`acting note: ${String(entry.actingNote).trim()}`);
        if (!bits.length) continue;
        bits.push(`emotional range ${rangeFor(entry)}/5 (1 = very restrained, 5 = very expressive)`);
        lines.push(`  ${name} — ${bits.join('; ')}`);
        if (lines.length >= 15) break;
    }
    if (!lines.length) return [];
    return ['- Pick e to fit each character\'s way of speaking (stay within their range; when unsure, the calmer word):', ...lines];
}

/** Keep the instruction in (or out of) the prompt to match the setting and the current bot. */
function updateInlinePrompt() {
    const ctx = SillyTavern.getContext();
    if (typeof ctx.setExtensionPrompt !== 'function') return;
    // position 1 = in chat, depth 0 = right at the end (best followed), role 0 = system
    try {
        ctx.setExtensionPrompt(INLINE_PROMPT_KEY, inlineTagsActive() ? inlineTagInstruction() : '', 1, 0, false, 0);
    } catch (e) {
        console.warn(LOG, 'could not set the voice-tag prompt', e);
    }
}

const VOICE_TAG_RE = /<v\b([^>]*)>([\s\S]*?)<\/v\s*>/gi;
const SFX_TAG_RE = /<sfx\b([^>]*?)\/?>(?:\s*<\/sfx\s*>)?/gi;
const VOICE_OR_SFX_RE = /<v\b([^>]*)>([\s\S]*?)<\/v\s*>|<sfx\b([^>]*?)\/?>(?:\s*<\/sfx\s*>)?/gi;

function voiceTagAttr(attrs, name) {
    const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
    return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

/** Lines from <v> tags in a raw message, in order: { speaker, tag, thought, text }. */
function parseVoiceTags(raw) {
    const out = [];
    for (const m of String(raw ?? '').matchAll(VOICE_OR_SFX_RE)) {
        if (m[3] !== undefined) {
            // <sfx n="door slam"/> — a sound effect at this spot
            const tag = voiceTagAttr(m[3], 'n').replace(/[[\]]/g, '').trim();
            if (tag) out.push({ sfx: true, text: `[${tag}]` });
            continue;
        }
        const inner = cleanMessageText(m[2]).replace(/^[\s"\u201C\u300C\u300E*]+|[\s"\u201D\u300D\u300F*]+$/g, '').trim();
        if (!/\p{L}/u.test(inner)) continue;
        out.push({
            speaker: voiceTagAttr(m[1], 'n') || 'unknown',
            tag: voiceTagAttr(m[1], 'e').replace(/[[\]]/g, ''),
            thought: /^(1|true|yes)$/i.test(voiceTagAttr(m[1], 't')),
            text: inner,
        });
    }
    return out;
}

/** Formatting tags that wrap story text (kept); any other paired tag is a side block (<choices>, status, variables…). */
const STORY_TAGS = new Set(['v', 'sfx', 'span', 'font', 'b', 'i', 'em', 'strong', 'u', 's', 'del', 'p', 'q', 'small', 'big', 'mark', 'sub', 'sup', 'br', 'center']);

/** The story text only: drops side blocks like <choices>…</choices> or <UpdateVariable>…</UpdateVariable>. */
function stripSideBlocks(raw) {
    let out = String(raw ?? '');
    for (let pass = 0; pass < 5; pass++) {
        const next = out.replace(/<([a-zA-Z][\w:-]*)\b[^>]*>[\s\S]*?<\/\1\s*>/g, (m, name) => (STORY_TAGS.has(name.toLowerCase()) ? m : ' '));
        if (next === out) break;
        out = next;
    }
    return out;
}

/**
 * Lines from the model's own voice tags, lined up with the story's real quotes.
 * Returns { script, missing: [{ text, line }], total } — `missing` are quotes the model forgot to tag
 * (their line is a placeholder to fill), or null when the tags can't be used at all.
 * With a translation on screen, speakers carry over by order (all quotes must be tagged).
 * Quotes inside side blocks (choices, status windows) don't count — they aren't spoken lines.
 */
function alignVoiceTags(message, text) {
    const tagged = parseVoiceTags(stripSideBlocks(message?.mes));
    if (!tagged.length) return null;
    const speech = tagged.filter(t => !t.thought && !t.sfx);
    const s = getSettings();
    let sfxLeft = s.sfxEnabled ? sfxLimit() : 0;
    const keepSfx = (t) => (parseSfx(t?.text).stop || isMusicTag(t?.text) || sfxLeft-- > 0); // a stop or the music never falls to the limit
    const flat = t => normForMatch(t).replace(/\s+/g, '');
    const shownIsOriginal = flat(cleanMessageText(String(message.mes).replace(VOICE_TAG_RE, '$2'))) === flat(text);
    let shownRaw = message.mes;
    if (!shownIsOriginal) {
        const shown = getShownTranslation(message);
        const pairs = bilingualParts(shown);
        shownRaw = pairs ? pairs.trans.join('\n') : (shown || text);
    }
    const quotes = quoteSegments(cleanMessageText(stripSideBlocks(shownRaw)));
    const toLine = (t, lineText) => {
        if (t.sfx) return { speaker: 'SFX', gender: 'u', type: 'sfx', tag: '', text: t.text };
        const g = findCastEntry(t.speaker)?.gender;
        return {
            speaker: t.speaker,
            gender: g === 'm' || g === 'f' ? g : 'u',
            type: t.thought ? 'thought' : 'speech',
            tag: t.tag,
            text: lineText,
        };
    };
    const extra = t => (t.sfx ? keepSfx(t) : (t.thought && s.includeThoughts));

    if (!shownIsOriginal) {
        // reading a translation: same number of quotes → the n-th tag belongs to the n-th translated quote
        if (speech.length !== quotes.length || !quotes.length) return null;
        let k = 0;
        const out = [];
        for (const t of tagged) {
            if (t.sfx) { if (keepSfx(t)) out.push(toLine(t)); continue; }
            if (t.thought) continue;
            out.push(toLine(t, quotes[k++].text));
        }
        return { script: out, missing: [], total: quotes.length };
    }

    // reading as written: line each story quote up with a tag (the tag may wrap only part of it, or some narration too)
    const same = (q, t) => {
        const a = flat(q);
        const b = flat(t);
        if (!a || !b) return false;
        return a === b || a.includes(b) || b.includes(a) || (a.length >= 8 && b.length >= 8 && a.slice(0, 8) === b.slice(0, 8));
    };
    const out = [];
    const missing = [];
    let p = 0;
    let lastTag = null;
    let matched = 0;
    for (const q of quotes) {
        let found = -1;
        for (let j = p, seen = 0; j < tagged.length && seen < 4; j++) {
            if (tagged[j].sfx || tagged[j].thought) continue;
            seen++;
            if (same(q.text, tagged[j].text)) { found = j; break; }
        }
        if (found < 0) {
            // one tag wrapped two quotes → the second one belongs to the same speaker
            if (lastTag && flat(lastTag.text).includes(flat(q.text))) {
                out.push(toLine(lastTag, q.text));
                matched++;
                continue;
            }
            const line = { speaker: 'unknown', gender: 'u', type: 'speech', tag: '', text: q.text };
            out.push(line);
            missing.push({ text: q.text, line });
            continue;
        }
        // sounds / thoughts that came before this quote keep their place; stray tags with no quote are dropped
        for (let j = p; j < found; j++) if ((tagged[j].sfx || tagged[j].thought) && extra(tagged[j])) out.push(toLine(tagged[j], tagged[j].text));
        out.push(toLine(tagged[found], q.text));
        lastTag = tagged[found];
        matched++;
        p = found + 1;
    }
    for (let j = p; j < tagged.length; j++) if ((tagged[j].sfx || tagged[j].thought) && extra(tagged[j])) out.push(toLine(tagged[j], tagged[j].text));
    if (quotes.length && !matched) return null; // the tags don't belong to this text
    return { script: out, missing, total: quotes.length };
}

/**
 * 🚀 script: the model's tags, with any quote it forgot filled in by a tiny fast-classify call for just those quotes.
 * Returns { script, status: 'ok' | 'fill' } or null (then the normal classifier runs).
 */
async function scriptFromVoiceTags(message, text, messageId, prevText) {
    const r = alignVoiceTags(message, text);
    if (!r) return null;
    if (!r.missing.length) return { script: r.script, status: 'ok' };
    // mostly untagged → the normal path does a better job
    if (r.missing.length > Math.max(1, Math.floor(r.total / 2))) return null;
    const flat = t => normForMatch(t).replace(/\s+/g, '');
    const all = quoteSegments(text);
    const segs = [];
    for (const m of r.missing) {
        const seg = all.find(sg => flat(sg.text) === flat(m.text) && !segs.includes(sg));
        if (!seg) return null;
        segs.push(seg);
    }
    segs.sort((a, b) => a.start - b.start);
    let filled;
    try {
        filled = (await runFastClassifier(text, segs, prevText, userNameFor(messageId))).filter(l => l.type !== 'sfx');
    } catch (e) {
        console.warn(LOG, '🚀 could not fill the untagged quotes', e);
        return null;
    }
    const script = [];
    for (const line of r.script) {
        const m = r.missing.find(x => x.line === line);
        if (!m) { script.push(line); continue; }
        const l = filled.find(x => flat(x.text) === flat(m.text));
        if (!l) continue; // the model said it isn't spoken
        script.push({ ...line, speaker: l.speaker, gender: l.gender, tag: l.tag, type: l.type === 'thought' ? 'thought' : 'speech' });
    }
    return { script, status: 'fill' };
}

/** 🚀 성공률: the last 20 tagged replies — 'ok' (tags only), 'fill' (a few quotes filled in), 'miss' (classified as usual). */
function noteInlineResult(status) {
    const s = getSettings();
    const list = Array.isArray(s.inlineStats) ? s.inlineStats : [];
    list.push(status);
    s.inlineStats = list.slice(-20);
    save();
    renderInlineStats();
}

function renderInlineStats() {
    const list = getSettings().inlineStats ?? [];
    const $el = $('#voice_cast_inline_stats');
    if (!$el.length) return;
    if (!list.length) { $el.text(''); return; }
    const n = k => list.filter(x => x === k).length;
    $el.text(`최근 ${list.length}개: 바로 ${n('ok')} · 빠진 대사만 메움 ${n('fill')} · 다시 분류 ${n('miss')}`);
}

/** Some setups show tags as text instead of hiding them — strip any visible <v ...> / </v>. */
function hideVoiceTagText(root) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const hits = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (/<\/?(?:v|sfx)\b[^<>]*>/i.test(n.nodeValue ?? '')) hits.push(n);
    }
    for (const n of hits) n.nodeValue = n.nodeValue.replace(/<\/?(?:v|sfx)\b[^<>]*>/gi, '');
}

async function runFastClassifier(text, segs, prevText, userName) {
    const s = getSettings();
    const ctx = SillyTavern.getContext();
    const { system, user } = buildFastPrompt(text, segs, prevText, userName);
    const timeoutSec = 60;
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('빠른 분류 시간 초과')), timeoutSec * 1000);
    });
    try {
        const raw = await Promise.race([classifierRaw(s, ctx, system, user), timeout]);
        return parseFastOutput(raw, segs);
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Returns the cached script for a message, or classifies it now.
 */
const scriptInflight = new Map(); // messageId -> Promise (avoids classifying the same message twice at once)

function scriptKey(text) {
    const s = getSettings();
    const extra = s.voiceLang === 'translate' ? `|${variantKey()}` : '';
    return hashString(`${text}|${s.includeThoughts ? 1 : 0}${extra}`);
}

async function getScript(messageId, { force = false } = {}) {
    const inflightKey = `${messageId}|${variantKey()}`;
    const running = scriptInflight.get(inflightKey);
    if (running && !force) return running;
    const p = getScriptInner(messageId, { force }).finally(() => {
        if (scriptInflight.get(inflightKey) === p) scriptInflight.delete(inflightKey);
    });
    // the script is ready → its ▶ buttons show up right away
    p.then(() => setTimeout(() => redecorateMessage(messageId), 0)).catch(() => {});
    scriptInflight.set(inflightKey, p);
    return p;
}

/**
 * New script for an edited message: every line whose text (and speaker) is the same as before
 * gets its old take back, so only the changed lines are made again (no credits for the rest).
 */
/** Scripts this message already has voices for (this voice language): current one, older 📚 versions, other swipes. */
function takeSources(message) {
    const key = variantKey();
    const out = [];
    const addRoot = (root) => {
        if (!root || typeof root !== 'object') return;
        const cur = root.variants?.[key]?.script ?? (key === 'display' && !root.variants ? root.script : null);
        if (Array.isArray(cur)) out.push(cur);
        const hist = root.history?.[key];
        if (Array.isArray(hist)) for (const h of hist) if (Array.isArray(h?.script)) out.push(h.script);
    };
    addRoot(message?.extra?.[MODULE_NAME]);
    const swipes = Array.isArray(message?.swipe_info) ? message.swipe_info : [];
    swipes.forEach((info, i) => { if (i !== message.swipe_id) addRoot(info?.extra?.[MODULE_NAME]); });
    return out.filter(sc => sc.some(l => l?.audioKey));
}

function carryOverTakes(oldScript, newScript) {
    const flat = t => normForMatch(t).replace(/\s+/g, '');
    const used = new Set();
    let kept = 0;
    // oldScript may also be a list of scripts (the previous one first, then older 📚 versions)
    const pool = (Array.isArray(oldScript?.[0]) ? oldScript.flat() : oldScript).filter(o => o && typeof o === 'object');
    for (const line of newScript) {
        if (!line || line.audioKey) continue;
        const text = flat(line.orig ?? line.text);
        if (!text) continue;
        const cands = pool.filter(o => o.audioKey && !used.has(o) && (o.type ?? 'speech') === (line.type ?? 'speech') && flat(o.orig ?? o.text) === text);
        // same speaker first; then a line that would be read by the same voice anyway (speaker just named differently)
        const voice = pickVoice(line);
        const old = cands.find(o => normName(o.speaker) === normName(line.speaker))
            ?? (line.type === 'sfx' ? cands[0] : null)
            ?? (voice ? cands.find(o => pickVoice(o) === voice) : null);
        if (!old) continue;
        used.add(old);
        line.audioKey = old.audioKey;
        line.tag = old.tag;
        if (old.voiceId) line.voiceId = old.voiceId;
        kept++;
    }
    if (kept) console.debug(LOG, `edited message: kept ${kept} voice take(s)`);
    return kept;
}

async function getScriptInner(messageId, { force = false } = {}) {
    const ctx = SillyTavern.getContext();
    const message = ctx.chat[messageId];
    if (!message) throw new Error('메시지를 찾을 수 없어요.');

    const s = getSettings();
    const text = getMessageText(message);
    if (!text) return [];

    const textHash = hashString(text);
    const key = scriptKey(text);
    const cached = getStoredEntry(message);
    if (Array.isArray(cached?.script)) fixUserSpeaker(cached.script, messageId);
    // 1인 모드 can't translate (that needs the AI), so it only applies when reading as written
    const solo = soloOn() && s.voiceLang !== 'translate';
    const soloKey = `${key}|solo`;
    if (!force && Array.isArray(cached?.script) && cached.textHash && cached.textHash !== textHash && scriptStillFits(cached, text)) {
        // only the narration or the spacing changed (e.g. another extension tidied the reply) → same script, no new 📚 version
        cached.textHash = textHash;
        if (!cached.edited) cached.hash = String(cached.hash ?? '').endsWith('|solo') ? soloKey : key;
        await ctx.saveChat();
        return cached.script;
    }
    // scripts made before 3.9.0 learn what was spoken in them the first time they're used
    if (Array.isArray(cached?.script) && !cached.quoteHash && cached.textHash === textHash) cached.quoteHash = quoteSig(text);
    if (!force && Array.isArray(cached?.script)) {
        // A script the user edited is kept as long as the message text itself didn't change
        if (cached.edited && cached.textHash === textHash) return cached.script;
        if (cached.hash === key) return cached.script; // an AI script is better and already paid for
        if (solo && cached.hash === soloKey) return cached.script;
    }
    if (solo) {
        const script = soloScript(message, messageId, text);
        if (!cached || cached.textHash !== textHash) {
            const sources = takeSources(message);
            if (sources.length) carryOverTakes(sources, script);
        }
        setStoredEntry(message, { hash: soloKey, textHash, script, edited: false }, { keepOld: !!cached && (cached.textHash !== textHash || force) });
        await ctx.saveChat();
        return script;
    }

    let prevText = '';
    const contextChars = Number(s.contextChars) || 0;
    if (contextChars > 0 && messageId > 0) {
        const prev = ctx.chat[messageId - 1];
        if (prev) prevText = getMessageText(prev).slice(-contextChars);
    }

    let script = null;
    let fromTags = false;
    let retried = false;
    const classifyStart = performance.now();
    // 기다림 없이 바로 듣기: the model already said who speaks — no classifier call at all
    if (s.inlineTags && !message.is_user && s.voiceLang !== 'translate' && inlineTagsActive()) {
        const hasTags = /<(?:v|sfx)\b/i.test(String(message.mes ?? ''));
        const r = hasTags ? await scriptFromVoiceTags(message, text, messageId, prevText) : null;
        if (r) {
            script = r.script;
            fromTags = true;
            noteInlineResult(r.status);
        } else if (!force && messageId === ctx.chat.length - 1 && quoteSegments(text).length) {
            // tags missing or unusable → classified as usual (counted only for the newest reply that has dialogue)
            noteInlineResult('miss');
            if (hasTags) toastr.info('🚀 태그가 많이 빠져서 이 메시지는 평소처럼 분류했어요.', 'MultiCast TTS', { timeOut: 2500 });
        }
    }
    // 빠른 분류: lines are quotes (+ *asterisk* pieces when inner thoughts are on); not with AI translation
    if (!script && s.fastClassify && s.voiceLang !== 'translate') {
        const segs = quoteSegments(text, { stars: !!s.includeThoughts });
        if (segs.length) {
            try {
                script = await runFastClassifier(text, segs, prevText, userNameFor(messageId));
            } catch (e) {
                // the connection itself failed → trying again the long way would only fail slower; say why now
                if (!(e instanceof ClassifierError) && !/시간 초과/.test(String(e?.message))) throw e;
                console.warn(LOG, 'fast classify answer unusable, using the full classifier', e, e?.raw);
                setStatus(messageId, '<i class="fa-solid fa-spinner fa-spin"></i> 빠른 분류 답이 이상해서 다시 분류 중…');
                retried = true;
                script = null;
            }
        }
    }
    script ??= await runClassifier(text, prevText, userNameFor(messageId));
    if (!fromTags) {
        const sec = ((performance.now() - classifyStart) / 1000).toFixed(1);
        console.info(LOG, `classified message ${messageId} in ${sec}s${retried ? ' (retried)' : ''}`);
        if (getSettings().showClassifyTime) toastr.info(`대사 분류 ${sec}초${retried ? ' (한 번 다시 함)' : ''}`, 'MultiCast TTS', { timeOut: 2000 });
    }

    // the message was edited (or re-classified) → lines that didn't change keep the voice already made for them
    // (also from older 📚 versions and the other swipes of this message, so swiping back and forth costs nothing)
    if (!cached || (Array.isArray(cached.script) && cached.script !== script && cached.textHash !== textHash)) {
        const sources = takeSources(message).filter(src => src !== script);
        if (sources.length) carryOverTakes(sources, script);
    }
    setStoredEntry(message, { hash: key, textHash, script, edited: false }, { keepOld: !!cached && (cached.textHash !== textHash || force) });
    // the tags did their job → take them out of the message so the chat file and every later prompt stay as light as before
    if (fromTags) stripVoiceTagsFromMessage(message);
    await ctx.saveChat();
    return script;
}

function stripVoiceTagsFromMessage(message) {
    const strip = t => String(t).replace(VOICE_TAG_RE, '$2').replace(SFX_TAG_RE, '');
    const before = message.mes;
    message.mes = strip(before);
    // the open swipe keeps its own copy of the text
    if (Array.isArray(message.swipes) && Number.isInteger(message.swipe_id) && message.swipes[message.swipe_id] === before) {
        message.swipes[message.swipe_id] = message.mes;
    }
}

/**
 * Older scripts could label the user's lines with the persona that happened to be selected
 * (e.g. "Mia") instead of the one the chat was written with (e.g. "Edith"). If that name has
 * no cast row, point it at the chat's user character so their voice and color apply.
 */
function fixUserSpeaker(script, messageId) {
    const ctx = SillyTavern.getContext();
    const real = userNameFor(messageId);
    const selected = ctx.name1;
    if (!real || !selected || normName(real) === normName(selected)) return;
    const hasRow = name => allCastEntries().some(e => entryNames(e, selected).includes(normName(name)));
    if (hasRow(selected)) return;
    for (const line of script) {
        if (normName(line?.speaker) === normName(selected)) line.speaker = real;
    }
}

/** 📜 Forget this message's scripts (every voice language + older versions). Audio files stay in the cache. */
async function clearMessageScripts(messageId) {
    const ctx = SillyTavern.getContext();
    const message = ctx.chat?.[messageId];
    if (!message?.extra?.[MODULE_NAME]) return false;
    if (playingMessageId === messageId) stopPlayback();
    delete message.extra[MODULE_NAME];
    await ctx.saveChat();
    redecorateMessage(messageId);
    return true;
}

/** 📜 Forget every script in the open chat (all swipes too). Returns how many messages had one. */
async function clearChatScripts() {
    const ctx = SillyTavern.getContext();
    let n = 0;
    stopPlayback();
    for (const message of ctx.chat ?? []) {
        if (message?.extra?.[MODULE_NAME]) { delete message.extra[MODULE_NAME]; n++; }
        for (const info of Array.isArray(message?.swipe_info) ? message.swipe_info : []) {
            if (info?.extra?.[MODULE_NAME]) delete info.extra[MODULE_NAME];
        }
    }
    await ctx.saveChat();
    refreshLineButtons({ rebuild: true });
    markAllScriptButtons();
    return n;
}

/** Make an older script the current one again; the current one becomes an older version. */
async function restoreScriptVersion(messageId, historyIndex, script) {
    const ctx = SillyTavern.getContext();
    const message = ctx.chat[messageId];
    if (!message) return;
    const root = message.extra?.[MODULE_NAME];
    const list = root?.history?.[variantKey()];
    if (Array.isArray(list)) list.splice(historyIndex, 1);
    const text = getMessageText(message);
    setStoredEntry(message, { hash: scriptKey(text), textHash: hashString(text), script, edited: true }, { keepOld: true });
    await ctx.saveChat();
}

async function saveEditedScript(messageId, script) {
    const ctx = SillyTavern.getContext();
    const message = ctx.chat[messageId];
    if (!message) return;
    const text = getMessageText(message);
    setStoredEntry(message, {
        hash: scriptKey(text),
        textHash: hashString(text),
        script,
        edited: true,
    });
    await ctx.saveChat();
}

// ---------------------------------------------------------------------------
// Voice mapping
// ---------------------------------------------------------------------------

function findCastEntry(speaker) {
    const userName = SillyTavern.getContext().name1;
    let target = normName(speaker);
    if (!target) return null;
    if (['{{user}}', 'user', '유저'].includes(target)) target = normName(userName);
    const entries = allCastEntries(); // bot cast first, then shared

    // exact name/alias match ("{{user}}" counts as the persona name)
    let matches = entries.filter(e => entryNames(e, userName).includes(target));
    // looser match: one contains the other (e.g. "서윤" vs "한서윤")
    if (!matches.length) {
        matches = entries.filter(e => entryNames(e, userName)
            .some(n => n.length >= 2 && (target.includes(n) || n.includes(target))));
    }
    if (!matches.length) return null;
    if (matches.length === 1) return matches[0];
    // The same character can have rows in both casts (e.g. the persona: voice in the shared cast,
    // highlight color in this bot's cast). Combine them: each setting comes from the first row that has it.
    const merged = {};
    for (const e of [...matches].reverse()) {
        for (const [k, v] of Object.entries(e)) {
            if (v !== '' && v !== null && v !== undefined) merged[k] = v;
        }
    }
    merged.voiceId = (matches.find(e => e.voiceId) ?? {}).voiceId ?? '';
    return merged;
}

function pickVoice(line) {
    const s = getSettings();
    if (isSfxStop(line)) return '';
    if (line.type === 'sfx' && autoMusicOf(line)) return autoMusicAllowed() ? MUSICGEN_VOICE : '';
    if (line.type === 'sfx' && s.sfxGenerate === false) return '';
    // a sound a character makes ("[panting, by Name]") and no own sound for it: that character's own voice acts it out
    if (line.type === 'sfx' && !line.voiceId) {
        const by = parseSfx(line.text).by;
        const own = by ? findCastEntry(by)?.voiceId : '';
        const p = own ? providerOf(own) : '';
        // ElevenLabs needs a tag-reading model for this; a Fish Audio voice always reads [cues]
        if ((p === 'elevenlabs' && modelInfo(s.model).tags) || (p === 'fish' && s.useTags)) return own;
    }
    // the sound-effect model makes it — unless this line was given a voice of its own to act the sound out
    if (line.type === 'sfx' && sfxGenReady() && !(line.voiceId && providerOf(line.voiceId) === 'elevenlabs')) return SFXGEN_VOICE;
    if (line.type === 'sfx') {
        // a sound made from its [tag] is an ElevenLabs thing: never send one to another service
        return [line.voiceId, s.sfxVoiceId, s.unknownVoiceId, s.maleVoiceId, s.femaleVoiceId].find(v => v && providerOf(v) === 'elevenlabs') || '';
    }
    if (line.voiceId) return line.voiceId; // manual override from the script editor
    const entry = findCastEntry(line.speaker);
    if (entry?.voiceId) return entry.voiceId;
    // no voice assigned yet: use the gender from the line, or the one set in the cast row
    const gender = line.gender !== 'u' ? line.gender : (entry?.gender ?? 'u');
    if (gender === 'm' && s.maleVoiceId) return s.maleVoiceId;
    if (gender === 'f' && s.femaleVoiceId) return s.femaleVoiceId;
    return s.unknownVoiceId || s.maleVoiceId || s.femaleVoiceId || '';
}

// Sounds a voice makes, written out so the voice has something to say along with the [tag] (the tag sets how it sounds).
const SFX_VOCAL_TEXT = [
    [/\b(?:stifled|muffled|suppressed)\s+(?:moan|groan)/, ['mmf... mmh...', 'nnmh... hm...', 'mm— mmh...']],
    [/\b(?:soft|quiet|small|little)\s+moan/, ['mmh... ahh...', 'ahh... mmn...', 'hnn... mmh...']],
    [/\bmoan/, ['mmh... nngh... ahh...', 'ahh... ahh... mmh...', 'hnn... ahh... ahh...', 'nnh... ahh... mmh...']],
    [/\bgroan/, ['nngh... hhh...', 'ugh... nngh...', 'hhngh... hhh...']],
    [/\bgrunt/, ['hngh.', 'hff... ngh.', 'nngh—']],
    [/\b(?:shaky|trembling|unsteady)\s+breath/, ['hh... hhah...', 'haa... hh... hah...']],
    [/\b(?:ragged|heavy|hard|labou?red)\s+(?:breath|pant)/, ['hhah... hhah... hhh...', 'haa... haa... hff...', 'hhh... hah... hhah...']],
    [/\b(?:sharp\s+inhale|inhales?\s+sharply)/, ['hhk—!', 'hh—!']],
    [/\b(?:pant|breath|breathless|huff|gasping for)/, ['hah... hah... hahh...', 'hah... hah... hah...', 'haa... hah... hahh...']],
    [/\b(?:whimper|whine)/, ['nn... hnn... hah...', 'hnn... nnh...', 'nnh... hah... hnn...']],
    [/\bsob/, ['hic... hnn...', 'hh... hic... nnh...']],
    [/\bgasp/, ['hah—!', 'ah—!', 'hah—! ...hah...']],
    [/\bsigh/, ['haah...', 'hhh... haah...']],
    [/\byawn/, ['haaah... mm...', 'hwaaah... mmh...']],
    [/\b(?:sniff|smell|inhal)/, ['hff... hmm...', 'sff... hmm...']],
    [/\bpurr/, ['mmmh...', 'mmh... mmm...']],
    [/\b(?:chuckl|laugh|giggl|snicker)/, ['heh... heh heh...', 'hehe...', 'heh.']],
    [/\b(?:scoff|snort)/, ['hmph.', 'hah.']],
    [/\bhum(?:s|ming)?\b(?!\s+of)/, ['mm-mm... hmm...']], // a person humming, not "the hum of the fridge"
    [/\b(?:swallow|gulp)/, ['ngh... *gulp*']],
];
/**
 * The sound written out, so the voice has something to say along with its [tag]. A few takes per sound;
 * which one is fixed by the tag itself (so a saved voice is found again), and "x3" goes through them in turn.
 */
function sfxVocalText(fx) {
    const name = String(fx?.name ?? '').toLowerCase();
    const found = SFX_VOCAL_TEXT.find(([re]) => re.test(name));
    if (!found) return '';
    const takes = found[1];
    const times = Math.max(1, Math.min(4, Number(fx?.count) || 1));
    const first = parseInt(hashString(`${name}|${fx?.by ?? ''}`), 36) % takes.length || 0;
    return Array.from({ length: times }, (_, k) => takes[(first + k) % takes.length]).join(' ');
}

/** Sound-effect lines only play when the option is on and the model understands [tags]. */
/** The classifier is told too, so it does not spend its few sound slots on sounds that will never play. */
function sfxBlockRule() {
    const names = sfxBlockList().map(w => w.join(' '));
    return names.length ? [`- Never add these sounds (the user does not want them): ${names.slice(0, 40).join(', ')}.`] : [];
}

/** The 🚫 list as word groups: [["sheets", "rustle"], ["zipper"]]. */
function sfxBlockList() {
    return String(getSettings().sfxBlock ?? '').split(/[\n,]+/).map(sfxWords).filter(w => w.length);
}

/** A sound line the user never wants to hear: every word of a blocked name is in its name ("rustle" blocks "sheets rustling"). */
function sfxBlocked(line) {
    if (line?.type !== 'sfx' || isSfxStop(line) || autoMusicOf(line)) return false;
    const words = sfxWords(parseSfx(line.text).name);
    return words.length > 0 && sfxBlockList().some(block => block.every(b => words.some(w => sfxWordIs(w, b))));
}

function sfxPlayable(line = null) {
    const s = getSettings();
    if (!s.sfxEnabled) return false;
    if (line && isSfxStop(line)) return true;
    if (line && localSfxFor(line)) return true;
    if (line && autoMusicOf(line)) return autoMusicAllowed();
    return s.sfxGenerate !== false && (sfxGenReady() || !!modelInfo(s.model).tags);
}

// ---------------------------------------------------------------------------
// Bundled sound effects (CC0) — sfx/<name>.mp3 next to this file.
// A script line like "[door slamming]" is matched to a file by keywords; "~word" = weak/generic match.
let SFX_BASE = '/scripts/extensions/third-party/voice-cast/sfx/';
try { SFX_BASE = new URL('./sfx/', import.meta.url).href; } catch { /* keep the default path */ }
const SFX_KEY_PREFIX = 'sfxfile:';
const SFX_LIBRARY = [
    // sounds we don't ship: never pass these off as something else (falls back to the ElevenLabs tag)
    { files: [], words: ['dog', 'bark', 'clap', 'applause', 'siren', 'car', 'engine', 'horn', 'scream', 'laugh', 'music'] },
    // intimate sounds that only share a word with a bundled one ("skin slap" is not a punch, "bed creak" not a door,
    // "rustling sheets" not paper): never passed off as those — an own sound or the sound-effect model makes them
    { files: [], words: ['skin slap', 'bed creak', 'sheets', 'blanket', 'mattress', 'thrust'] },
    // 3.3.0: made for this extension from scratch (synthesized), so there is no recording to credit
    { files: ['phone_vibrate'], words: ['vibrat', 'phone buzz', 'buzzing phone', 'buzz'] },
    { files: ['phone_ring'], words: ['phone ring', 'ringing phone', 'ringtone', 'cellphone ring', 'incoming call', '~phone', '~cellphone'] },
    { files: ['alarm_beep'], words: ['alarm', 'beep', 'alarm clock'] },
    { files: ['notification'], words: ['notification', 'message alert', 'text alert', 'new message', 'ping'] },
    { files: ['heartbeat'], words: ['heartbeat', 'heart beat', 'heart pound', 'heart thump', 'pounding heart'] },
    // rain: 18-second loops (CC0 recordings) — these always go on under the voices, see SFX_BED_FILES
    { files: ['rain_heavy'], words: ['heavy rain', 'pouring rain', 'downpour', 'rainstorm', 'torrential', 'rain hammering', 'rain pounding'] },
    { files: ['rain'], words: ['rain', 'drizzle'] },
    { files: ['door_slam', 'door_slam_2'], words: ['slam', 'door bang', 'door banging'] },
    { files: ['door_creak', 'door_creak_2'], words: ['creak', 'squeak'] },
    { files: ['door_close'], words: ['door close', 'door closing', 'door shut', 'closing door', 'door click'] },
    { files: ['door_open', 'door_open_2'], words: ['door open', 'opening door', 'door swing', '~door'] },
    { files: ['knock', 'knock_2'], words: ['knock', 'rap on', 'tapping on door'] },
    // "family": a sound named after the place ("on wooden floor", "in the rain") may only refine a sound of the same family
    // "place": words that count only after a step sound ("footsteps in the rain"), never on their own ("rain" stays rain)
    { files: ['footsteps_wood'], family: 'steps', words: ['wooden floor', 'floorboard', 'stairs', 'creaking floor'], place: ['wood', 'wooden', 'floorboard', 'stair', 'staircase', 'deck'] },
    { files: ['footsteps_wet'], family: 'steps', words: ['wet footsteps', 'wet steps', 'puddle', 'splashing steps'], place: ['rain', 'puddle', 'mud', 'water', 'wet', 'swamp'] },
    { files: ['running'], family: 'steps', words: ['running', 'run', 'sprint', 'rushing', 'hurried footsteps'] },
    { files: ['footsteps'], family: 'steps', words: ['footstep', 'steps', 'walking', 'pacing', '~approach'] },
    { files: ['glass_break', 'glass_break_2'], words: ['shatter', 'glass break', 'breaking glass', 'window break', 'glass crash'] },
    { files: ['glass_clink'], words: ['clink', 'cheers', 'glasses', 'toast'] },
    { files: ['shotgun'], words: ['shotgun'] },
    { files: ['pistol'], words: ['pistol', 'handgun', 'revolver'] },
    { files: ['gunshot', 'gunshot_2', 'gunshot_3'], words: ['gunshot', 'gun', 'shot', 'gunfire', 'rifle', '~bang'] },
    { files: ['bullet_hit'], words: ['bullet hit', 'bullet impact', 'ricochet', 'bullet strike'] },
    { files: ['explosion'], words: ['explosion', 'explode', 'blast', 'boom', 'detonat'] },
    { files: ['thunder'], words: ['thunder', 'lightning', 'rumble'] },
    { files: ['gong'], words: ['gong'] },
    { files: ['bell', 'bell_2'], words: ['bell', 'doorbell', 'chime', 'ring', 'ding'] },
    { files: ['unlock'], words: ['unlock', 'lock click', 'lock', 'latch'] },
    { files: ['key'], words: ['keys', 'key jingl', 'jingl'] },
    { files: ['paper'], words: ['paper', 'page', 'rustl', 'flipping', 'letter', 'book'] },
    { files: ['splash'], words: ['splash', 'water', 'plunge', 'dive'] },
    { files: ['switch'], words: ['switch', 'click', 'button'] },
    { files: ['dishes'], words: ['dishes', 'plates', 'cutlery', 'clatter'] },
    { files: ['pot'], words: ['pot', 'pan', 'kettle', 'cooking'] },
    { files: ['clang'], words: ['clang', 'clank', 'metal', 'sword clash', 'steel'] },
    { files: ['box_open'], words: ['box', 'lid', 'chest open', 'drawer', 'case open'] },
    { files: ['pickup'], words: ['pick up', 'picks up', 'grab', 'rummag'] },
    { files: ['drop'], words: ['drop', 'plop', 'falls to'] },
    { files: ['smash'], words: ['smash', 'wreck', 'crash'] },
    { files: ['impact', 'impact_2'], words: ['impact', 'collision', 'heavy hit', 'slammed into', 'crash into'] },
    { files: ['punch'], words: ['punch', 'slap', 'smack', 'hit', 'strike', 'kick', 'blow'] },
    { files: ['thud'], words: ['thud', 'thump', 'collapse', 'body fall', 'fall'] },
    { files: ['wood_crack'], words: ['crack', 'snap', 'branch', 'twig', 'splinter'] },
    { files: ['stones'], words: ['stone', 'rock', 'rubble', 'gravel', 'pebble'] },
    { files: ['wind'], words: ['wind', 'breeze', 'howl', 'gust'] },
    { files: ['whoosh'], words: ['whoosh', 'swish', 'swoosh', 'swing', 'swipe'] },
];
const SFX_TAG_HINT = 'rain, heavy rain, phone ringing, phone vibrating, alarm beeping, notification, heartbeat, door creaking, door slam, door opening, door closing, knock, footsteps, footsteps on wooden floor, wet footsteps, running, glass shattering, glasses clink, gunshot, pistol shot, shotgun, bullet hit, explosion, thunder, bell, gong, unlock, keys, paper rustling, splash, switch click, dishes, pot, metal clang, box opening, pick up, drop, smash, impact, punch, thud, wood cracking, stones, wind, whoosh';

/**
 * A sound line's text is "[name]" plus optional extras after commas, written by the AI or by hand:
 *   [knock, x3]        the narration counted it (2–4)
 *   [thunder, soft]    distant / faint · [door slam, loud]
 *   [typing, 4s]       keeps going for a few seconds under the voices (1–8s)
 *   [rain, ongoing]    background sound: goes on under the voices and into the next message
 *   [bed creak, fast]  pace: fast / slow (said again for a sound that is already repeating, it changes its pace)
 *   [panting, by Name] a sound a character makes: an own sound set aside for that character is used for it
 *   [stop]             every repeating / background sound fades out here · [stop: rain] just that one
 * Anything it does not know stays part of the name, so plain old tags work as before.
 */
const SFX_SOFT_WORDS = new Set(['soft', 'softly', 'quiet', 'quietly', 'faint', 'faintly', 'distant', 'far', 'muffled', 'gentle']);
const SFX_LOUD_WORDS = new Set(['loud', 'loudly', 'hard', 'heavy', 'violent', 'close']);
const SFX_ONGOING_WORDS = new Set(['ongoing', 'continues', 'continuing', 'background', 'ambient']);
const SFX_FAST_WORDS = new Set(['fast', 'faster', 'quick', 'quicker', 'rapid', 'frantic']);
const SFX_SLOW_WORDS = new Set(['slow', 'slower', 'slowly', 'lazy', 'unhurried']);
function parseSfx(text) {
    const out = { name: '', count: 1, gain: 1, rate: 1, seconds: 0, ongoing: false, stop: false, by: '' };
    const parts = String(text ?? '').replace(/[[\]]/g, ' ').split(/[,;]/).map(x => x.trim()).filter(Boolean);
    if (!parts.length) return out;
    const stop = /^(?:stop|stops|end|silence)\b[:\s-]*(.*)$/i.exec(parts[0]);
    if (stop) return { ...out, stop: true, name: [stop[1], ...parts.slice(1)].join(' ').replace(/\b(?:all|sounds?|loops?|sfx)\b/gi, ' ').trim() };
    const names = [parts[0]];
    for (const part of parts.slice(1)) {
        const q = part.toLowerCase();
        let m;
        if ((m = /^(?:x|×)\s*(\d)$|^(\d)\s*(?:x|×|times?)$/.exec(q))) out.count = Math.min(4, Math.max(1, Number(m[1] ?? m[2])));
        else if ((m = /^(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?$/.exec(q))) out.seconds = Math.min(8, Math.max(1, Number(m[1])));
        else if (SFX_SOFT_WORDS.has(q)) out.gain = 0.55;
        else if (SFX_LOUD_WORDS.has(q)) out.gain = 1.3;
        else if (SFX_ONGOING_WORDS.has(q)) out.ongoing = true;
        else if (SFX_FAST_WORDS.has(q)) out.rate = 1.25;
        else if (SFX_SLOW_WORDS.has(q)) out.rate = 0.8;
        else if ((m = /^by\s+(.+)$/i.exec(part))) out.by = m[1].trim(); // whose sound it is: [panting, by Name]
        else names.push(part);
    }
    // "knock x3" without the comma
    const tail = /^(.*\S)\s+(?:x|×)\s*(\d)$/i.exec(names[0]);
    if (tail && out.count === 1) { names[0] = tail[1]; out.count = Math.min(4, Math.max(1, Number(tail[2]))); }
    out.name = names.join(' ').trim();
    return out;
}
const SFX_BED_FILES = new Set(['rain', 'rain_heavy']);
function isBedFileKey(key) {
    return isLocalSfxKey(key) && SFX_BED_FILES.has(String(key).slice(SFX_KEY_PREFIX.length));
}
function isSfxStop(line) {
    return line?.type === 'sfx' && parseSfx(line.text).stop;
}
/** Does this sound go on under the voices instead of playing once? (a 🔁 sound, or the tag says so) */
function sfxIsBed(line, fx = parseSfx(line?.text)) {
    return line?.type === 'sfx' && !fx.stop && (isLoopSfxKey(line.audioKey) || isBedFileKey(line.audioKey) || fx.seconds > 0 || fx.ongoing);
}

function sfxWords(text) {
    return String(text ?? '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
}

/** The pack an own sound is filed under ('' = 직접 추가), and whether that pack is switched on. */
const sfxPackOf = (c) => String(c?.pack ?? '');
function sfxPackState(name) {
    const s = getSettings();
    if (!s.sfxPackState || typeof s.sfxPackState !== 'object') s.sfxPackState = {};
    return s.sfxPackState[name] ?? (s.sfxPackState[name] = {});
}
const sfxPackOn = (c) => !getSettings().sfxPackState?.[sfxPackOf(c)]?.off && !sfxOffHere(c);
/** Switched off for the bot that is open now only (it stays in use for every other bot). */
function sfxOffHere(c) {
    const bot = currentBot();
    return !!(bot && c?.offBy?.[bot.key]);
}

/** The user's own sounds as library entries (their keywords, or the name when no keywords). */
function customSfxLibrary(only = null) {
    // 🔞 sounds only exist while 🔞 성인 효과음 is on: never offered to the AI, never matched otherwise
    const adultOn = !!getSettings().adultSfx;
    const entries = [];
    const byWords = new Map();
    for (const c of (getSettings().customSfx ?? []).filter(x => x?.id && (adultOn || !x.adult) && sfxPackOn(x) && (!only || only(x)))) {
        const words = String(c.words || c.name || '').split(',').map(w => w.trim()).filter(Boolean);
        // two sounds with the very same words are takes of one sound: the tag picks between them (like the bundled variants)
        const key = words.map(w => w.toLowerCase()).sort().join('|');
        const same = key ? byWords.get(key) : null;
        if (same) { same.files.push(CUSTOM_SFX_PREFIX + c.id); continue; }
        const entry = { files: [CUSTOM_SFX_PREFIX + c.id], words };
        if (key) byWords.set(key, entry);
        entries.push(entry);
    }
    return entries;
}

/**
 * Sound for a sound-effect line: the user's own sounds first, then the bundled ones.
 * Returns 'name' (bundled) or 'custom:<id>', or '' when nothing fits (then the ElevenLabs tag is used).
 */
// sounds a person makes with voice or breath: no recordings of these are bundled
const SFX_VOCAL = /\b(?:moan\w*|groan\w*|pant\w*|breath\w*|gasp\w*|whimper\w*|whin\w*|sigh\w*|chuckl\w*|laugh\w*|giggl\w*|grunt\w*|hum\w*|purr\w*|growl\w*|sob\w*|cry\w*|inhal\w*|exhal\w*|mewl\w*|squeal\w*|yelp\w*)\b/i;

function localSfxFor(line) {
    if (line?.type !== 'sfx') return '';
    const fx = parseSfx(line.text);
    if (fx.stop) return '';
    const described = autoMusicOf(line);
    if (described) {
        const piece = findMusicFor(described);
        return piece ? CUSTOM_SFX_PREFIX + piece.id : '';
    }
    const words = sfxWords(fx.name);
    if (!words.length) return '';
    // "elevator ding and doors opening" is two sounds: a file would play only one of them,
    // so when the sound-effect model is there it makes the whole thing instead
    if (sfxGenReady() && getSettings().sfxGenerate !== false && SFX_JOINERS.test(` ${words.join(' ')} `)) return '';
    // "일렙으로 생성" picked for this line: skip the files (only while the sound-effect model can be reached)
    if (line.voiceId === SFXGEN_VOICE && sfxGenReady() && getSettings().sfxGenerate !== false) return '';
    // a sound set aside for the character who makes it comes first; one set aside for somebody else is never used
    const mine = (fx.by ? matchSfx(words, customSfxLibrary(c => sfxOwners(c).some(o => sfxOwnerIs(o, fx.by)))) : '')
        || matchSfx(words, customSfxLibrary(c => !sfxOwners(c).length && !c.voice)) // a 🗣️ voice sound needs someone chosen
        // nobody named and nothing for everyone: a sound kept for a character of this bot (in a one-character bot it is theirs)
        || (!fx.by ? matchSfx(words, customSfxLibrary(c => sfxOwners(c).length > 0)) : '');
    if (mine) return mine;
    if (!getSettings().sfxLocal) return '';
    if (fx.by && SFX_VOCAL.test(fx.name)) return ''; // that character's voice acts it
    return matchSfx(words, SFX_LIBRARY);
}

const SFX_JOINERS = / (and|then|followed by|while) /;

/** Whether an own sound kept for `who` belongs to the character a sound line names (aliases from the cast count). */
function sfxOwnerIs(who, by) {
    const a = normName(who);
    const b = normName(by);
    if (!a || !b) return false;
    if (a === b) return true;
    const entry = findCastEntry(by);
    return !!entry && entry === findCastEntry(who);
}

/**
 * The characters an own sound is kept for, in the bot (character or group) that is open now. Each bot has its own
 * list, made from the names of its cast; a sound with nobody listed here is for everyone in this bot.
 * (`who` is the single name of the first version, which applied to every bot; it stands until the list is edited.)
 */
function sfxOwners(c) {
    const bot = currentBot();
    const here = bot ? c?.whoBy?.[bot.key] : undefined;
    if (Array.isArray(here)) return here;
    return c?.who ? [c.who] : [];
}

/**
 * A sound a character makes ("[panting, by Name]") never plays under that same character's next line: one mouth
 * can't pant and talk at once, so it takes its own turn. Under someone else's line it may still overlap.
 */
function sfxMouthBusy(fx, lines, i) {
    if (!fx?.by) return false;
    for (let j = i + 1; j < lines.length; j++) {
        const src = lines[j]?.src;
        if (!src || src.type === 'sfx') continue;
        return sfxOwnerIs(src.speaker, fx.by);
    }
    return false;
}

/** Under the voices or in its own turn: the sound's own choice when it has one, else the 겹쳐 재생 switch. */
function sfxOverlaid(key) {
    const id = customSfxIdFromKey(key);
    const own = id ? (getSettings().customSfx ?? []).find(c => String(c.id) === String(id))?.lay : '';
    return own === 'over' ? true : own === 'turn' ? false : !!getSettings().sfxOverlay;
}

// words that start the "where" part of a sound tag: "footsteps | in the rain", "knock | on the window"
const SFX_PLACE_WORDS = new Set(['in', 'on', 'at', 'across', 'through', 'over', 'under', 'along', 'near', 'inside', 'outside', 'behind', 'from', 'against', 'during']); // not "into" or "up": they belong to sounds ("crash into", "pick up")

/**
 * The file for a sound tag. What makes the sound is named first and wins: the place after "in / on / across …" may
 * only pick a closer variant of that same sound ("footsteps on wooden floor" → wooden steps), never a different
 * sound ("footsteps in the rain" stays footsteps, not rain). A tag with no place part is matched as a whole.
 */
function matchSfx(words, library) {
    const cut = words.findIndex((w, i) => i > 0 && SFX_PLACE_WORDS.has(w));
    if (cut < 0) return matchSfxIn(words, library).file;
    const head = matchSfxIn(words.slice(0, cut), library);
    if (head.blocked) return '';
    if (!head.entry) return matchSfxIn(words, library).file; // "the sound of rain": nothing before the place word
    const whole = matchSfxIn(words, library, head.entry.family ? (e => e === head.entry || e.family === head.entry.family) : (e => e === head.entry));
    // the place has to point clearly at a closer variant; on a tie the sound that was named stays
    return whole.file && whole.score > head.score ? whole.file : head.file;
}

/**
 * Whether a word of a sound tag is the library word `p` or a form of it: "slam" ↔ "slamming", "knock" ↔ "knocks",
 * "rain" ↔ "rainstorm". A word that merely begins with the same letters is another word ("pan" is not "panting").
 */
function sfxWordIs(word, p) {
    if (word === p) return true;
    // rustle → rustling, close → closing
    if (p.length > 3 && p.endsWith('e') && word.startsWith(p.slice(0, -1)) && /^(?:ing|ed|er|ers)$/.test(word.slice(p.length - 1))) return true;
    if (!word.startsWith(p)) return false;
    const rest = word.slice(p.length);
    if (/^(?:s|es|d|ed|ing|er|ers|y)$/.test(rest)) return true;
    if (rest.length > 1 && rest[0] === p.at(-1) && /^(?:ing|ed|er|ers)$/.test(rest.slice(1))) return true; // slam → slamming
    return p.length >= 4 && rest.length >= 4; // a compound: rain → rainstorm
}

function matchSfxIn(words, library, allow = null) {
    let best = null;
    let bestScore = 0;
    for (const entry of library) {
        if (allow && entry.files.length && !allow(entry)) continue;
        for (const raw of allow ? [...entry.words, ...(entry.place ?? [])] : entry.words) {
            const weak = raw.startsWith('~');
            const phrase = sfxWords(raw);
            if (!phrase.length) continue; // e.g. a Korean-only name: nothing to match on
            // each phrase word must start a word in the tag, in order and next to each other ("slam" ↔ "slamming")
            let hit = false;
            let exact = false;
            for (let i = 0; i + phrase.length <= words.length && !exact; i++) {
                if (phrase.every((p, j) => sfxWordIs(words[i + j], p))) {
                    hit = true;
                    exact = phrase.every((p, j) => words[i + j] === p);
                }
            }
            if (!hit) continue;
            if (!entry.files.length) return { file: '', entry: null, blocked: true, score: 0 };
            // an exact word wins over a word that only starts the same ("spanking" → the 'spanking' sound, not 'spank')
            const score = phrase.length * (weak ? 0.5 : 1) + (exact ? 0.25 : 0);
            if (score > bestScore) { bestScore = score; best = entry; }
        }
    }
    if (!best) return { file: '', entry: null, blocked: false, score: 0 };
    // sounds with the very same words are takes of one sound: a different one each time a line is made
    // (a line keeps the take it got, so replaying a message sounds the same)
    return { file: best.files[Math.floor(Math.random() * best.files.length)], entry: best, blocked: false, score: bestScore };
}

const CUSTOM_SFX_PREFIX = 'custom:';
let customSfxStore = null;
function getCustomSfxStore() {
    if (customSfxStore) return customSfxStore;
    const lf = SillyTavern.libs?.localforage ?? globalThis.localforage;
    if (!lf) return null;
    // its own database, so "저장된 음성 지우기" and the size limit never touch the user's sounds
    customSfxStore = lf.createInstance({ name: 'SillyTavern_VoiceCast_SFX', storeName: 'custom' });
    return customSfxStore;
}

function isLocalSfxKey(key) {
    return typeof key === 'string' && key.startsWith(SFX_KEY_PREFIX);
}

function customSfxIdFromKey(key) {
    const rest = isLocalSfxKey(key) ? key.slice(SFX_KEY_PREFIX.length) : '';
    return rest.startsWith(CUSTOM_SFX_PREFIX) ? rest.slice(CUSTOM_SFX_PREFIX.length) : '';
}

/** Audio pinned to a line that can be replayed without credits (saved clip or bundled sound). */
function keyHasAudio(key) {
    return !!key && (isLocalSfxKey(key) || !!storeIndex?.[key]);
}

/** Accents offered in the per-character panel. The value is the English tag the voice model reads. */
const ACCENTS = [
    ['British accent', '영국'],
    ['American accent', '미국'],
    ['Southern US accent', '미국 남부'],
    ['New York accent', '뉴욕'],
    ['Australian accent', '호주'],
    ['Irish accent', '아일랜드'],
    ['Scottish accent', '스코틀랜드'],
    ['Indian English accent', '인도'],
    ['French accent', '프랑스'],
    ['German accent', '독일'],
    ['Italian accent', '이탈리아'],
    ['Spanish accent', '스페인'],
    ['Russian accent', '러시아'],
    ['Japanese accent', '일본'],
    ['Korean accent', '한국'],
    ['Chinese accent', '중국'],
];
const ACCENT_LEVELS = { slight: '약하게', '': '보통', strong: '강하게' };

/** Clean a typed accent: no brackets, no commas (one tag only). */
function cleanAccent(v) {
    return String(v ?? '').replace(/[\[\],]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/** Split a stored accent into { preset, level } when it is one of the listed ones; otherwise { custom }. */
function splitAccent(v) {
    const a = cleanAccent(v);
    if (!a) return { preset: '', level: '' };
    const m = /^(slight|strong)\s+(.+)$/i.exec(a);
    const level = m ? m[1].toLowerCase() : '';
    const base = m ? m[2] : a;
    const hit = ACCENTS.find(([tag]) => tag.toLowerCase() === base.toLowerCase());
    return hit ? { preset: hit[0], level } : { custom: a };
}

/** The accent tag of the character who says this line ('' when none is set). */
function accentOf(line) {
    return cleanAccent(findCastEntry(line?.speaker)?.accent);
}

/** Delivery tags for a spoken line, in order: thought tag, the character's accent, the character's "always" tags, the line's own tag. */
function deliveryTags(line) {
    const s = getSettings();
    const tags = [];
    if (line.type === 'thought' && s.thoughtTag?.trim()) tags.push(s.thoughtTag.trim());
    const accent = accentOf(line);
    if (accent && !tags.includes(accent)) tags.push(accent);
    const always = String(findCastEntry(line.speaker)?.alwaysTags ?? '').split(',').map(t => t.trim().replace(/^\[|\]$/g, '')).filter(Boolean);
    for (const t of always) if (!tags.includes(t)) tags.push(t);
    const shaped = shapeTag(line.tag, line);
    if (shaped && !tags.includes(shaped)) tags.push(shaped);
    return tags;
}

/**
 * 문장마다 연기: where a long line may change its delivery — the start of each sentence (offsets into the text).
 * Short lines, and sentences too short to carry a change, stay one beat. At most 6.
 */
function lineBeats(text) {
    const t = String(text ?? '');
    const starts = [0];
    if (t.length < 40) return starts;
    const re = /[.!?…。！？]+["'”’」』)\]]*\s+(?=\S)/gu;
    let m;
    while ((m = re.exec(t)) && starts.length < 6) {
        const at = m.index + m[0].length;
        // "Mr. Malfoy" and "you are... experienced" are not new sentences
        if (/(?:^|[\s"'“‘(])(?:Mr|Mrs|Ms|Mx|Dr|Prof|Sr|Jr|St|Mt|vs|etc|No)\.$/i.test(t.slice(0, m.index + 1))) continue;
        if (/^(?:\.{2,}|…+)$/.test(m[0].trim()) && /^\p{Ll}/u.test(t.slice(at))) continue;
        if (at - starts[starts.length - 1] >= 15 && t.length - at >= 8) starts.push(at);
    }
    return starts;
}

/** Can cues inside a line be used at all right now? (a tag-reading ElevenLabs model, or Fish Audio voices) */
function sentenceTagsOn() {
    const s = getSettings();
    return !!(s.sentenceTags && s.useTags && (modelInfo(s.model).tags || s.fishOn));
}

/** The line's text with its sentence cues put in (only where the classifier marked a change, and the text still splits the same way). */
function beatText(line) {
    const parts = Array.isArray(line?.parts) ? line.parts : null;
    if (!parts || !parts.some(Boolean) || !getSettings().sentenceTags) return line.text;
    const starts = lineBeats(line.text);
    if (starts.length !== parts.length + 1) return line.text; // the text was edited since
    let out = '';
    starts.forEach((at, i) => {
        const tag = i ? shapeTag(String(parts[i - 1] ?? '').replace(/[[\]]/g, '').trim(), line) : '';
        out += (tag ? `[${tag}] ` : '') + line.text.slice(at, starts[i + 1]);
    });
    return out;
}

/** Fish Audio's names for a pause; with tags off, cues inside the line are taken out so they aren't read aloud. */
function fishText(text, keepTags) {
    const t = String(text ?? '');
    if (!keepTags) return t.replace(/\s*\[[^\]\n]{1,60}\]\s*/g, ' ').replace(/\s+/g, ' ').trim() || t;
    return t.replace(/\[long pause\]/gi, '[long-break]').replace(/\[(?:short )?pause\]/gi, '[break]');
}

function buildTtsText(line, voiceId = '') {
    const s = getSettings();
    const provider = providerOf(voiceId);
    if (line.type !== 'sfx' && provider === 'gemini') {
        // Gemini takes the direction in plain words in front of the line
        const accent = s.useTags ? accentOf(line) : '';
        const tags = s.useTags ? deliveryTags(line).filter(t => t !== accent) : [];
        const how = [];
        if (accent) how.push(`with ${/^[aeiou]/i.test(accent) ? 'an' : 'a'} ${accent}`);
        if (tags.length) how.push(`in ${/^[aeiou]/i.test(tags[0]) ? 'an' : 'a'} ${tags.join(', ')} voice`);
        return how.length ? `Say this ${how.join(', ')}: ${line.text}` : line.text;
    }
    if (line.type !== 'sfx' && provider === 'minimax') return line.text; // no acting directions through this route
    if (line.type === 'sfx' && provider === 'sfxgen') return sfxGenText(line);
    if (line.type === 'sfx' && provider === 'musicgen') return musicGenText({ text: autoMusicOf(line), secs: s.bgmSeconds });
    if (line.type === 'sfx') {
        // a line with only [tags] counts as empty for ElevenLabs → add a quiet "..." so the tag has something to attach to
        const fx = parseSfx(line.text);
        const plain = fx.count === 1 && fx.gain === 1 && fx.rate === 1 && !fx.seconds && !fx.ongoing && !fx.by;
        const t = plain ? String(line.text ?? '').trim() : `[${fx.name}]`;
        const tag = t.startsWith('[') ? t.match(/^(\[[^\]]*\]\s*)+/)?.[0]?.trim() ?? t : `[${t}]`;
        const rest = t.startsWith('[') ? t.slice(tag.length).trim() : '';
        // a voice cannot make a breath or a moan from a tag alone: it needs something to say, so the sound is written out
        return `${tag} ${rest || sfxVocalText(fx) || '...'}`;
    }
    // Fish Audio reads [bracket] cues like ElevenLabs v4 does — whatever ElevenLabs model is picked
    const fish = provider === 'fish';
    if (!s.useTags || (!fish && !modelInfo(s.model).tags)) return fish ? fishText(line.text, false) : line.text;
    const tags = [];
    if (line.type === 'thought' && s.thoughtTag?.trim()) tags.push(s.thoughtTag.trim());
    // the character's accent and "always" tags (speech style), then the line's emotion tag
    const accent = accentOf(line);
    if (accent && !tags.includes(accent)) tags.push(accent);
    const always = String(findCastEntry(line.speaker)?.alwaysTags ?? '').split(',').map(t => t.trim().replace(/^\[|\]$/g, '')).filter(Boolean);
    for (const t of always) if (!tags.includes(t)) tags.push(t);
    const shaped = shapeTag(line.tag, line);
    if (shaped && !tags.includes(shaped)) tags.push(shaped);
    if (fish || v4Tags()) {
        // the accent keeps its own bracket; everything else about the delivery shares one, without repeats
        const parts = [];
        for (const t of tags) {
            if (t === accent) continue;
            for (const p of t.split(',').map(x => x.trim()).filter(Boolean)) {
                if (!parts.some(q => q.toLowerCase() === p.toLowerCase())) parts.push(p);
            }
        }
        const head = [accent ? `[${fish ? `with ${accent}` : accent}]` : '', parts.length ? `[${parts.join(', ')}]` : ''].filter(Boolean).join(' ');
        const out = head + (head ? ' ' : '') + beatText(line);
        return fish ? fishText(out, true) : out;
    }
    return tags.map(t => `[${t}]`).join(' ') + (tags.length ? ' ' : '') + beatText(line);
}

// ---------------------------------------------------------------------------
// ElevenLabs (through SillyTavern's server, uses the key saved in ST secrets)
// ---------------------------------------------------------------------------

// --- Audio cache: memory (blob URLs) + persistent IndexedDB (survives reloads) ---

const memoryUrls = new Map(); // key -> blob URL
const MEMORY_URL_LIMIT = 200;
const INDEX_KEY = '__index__';
let store = null;
let storeIndex = null; // { key: { t: lastUsed, size } }

function getStore() {
    if (store) return store;
    const lf = SillyTavern.libs?.localforage ?? globalThis.localforage;
    if (!lf) return null;
    store = lf.createInstance({ name: 'SillyTavern_VoiceCast', storeName: 'audio' });
    return store;
}

async function loadIndex() {
    if (storeIndex) return storeIndex;
    try {
        storeIndex = (await getStore()?.getItem(INDEX_KEY)) ?? {};
    } catch {
        storeIndex = {};
    }
    return storeIndex;
}

let indexSaveTimer = null;
function saveIndexSoon() {
    clearTimeout(indexSaveTimer);
    indexSaveTimer = setTimeout(() => {
        getStore()?.setItem(INDEX_KEY, storeIndex).catch(e => console.warn(LOG, 'index save failed', e));
    }, 1000);
}

function rememberUrl(key, blob) {
    if (memoryUrls.has(key)) return memoryUrls.get(key);
    const url = URL.createObjectURL(blob);
    memoryUrls.set(key, url);
    while (memoryUrls.size > MEMORY_URL_LIMIT) {
        const oldest = memoryUrls.keys().next().value;
        URL.revokeObjectURL(memoryUrls.get(oldest));
        memoryUrls.delete(oldest);
    }
    return url;
}

/** A 🔞 sound of my own while 🔞 성인 효과음 is off → stays silent (and is never remade with credits). */
function isBlockedAdultKey(key) {
    if (getSettings().adultSfx || !key || !isLocalSfxKey(key)) return false;
    const id = customSfxIdFromKey(key);
    return !!id && (getSettings().customSfx ?? []).some(c => String(c.id) === String(id) && c.adult);
}

async function getCachedAudio(key, { preview = false } = {}) {
    if (isLocalSfxKey(key)) {
        const customId = customSfxIdFromKey(key);
        if (!customId) return SFX_BASE + encodeURIComponent(key.slice(SFX_KEY_PREFIX.length)) + '.mp3';
        // a 🔞 sound saved in an old script stays silent while 🔞 성인 효과음 is off
        if (!preview && isBlockedAdultKey(key)) return null;
        if (memoryUrls.has(key)) return memoryUrls.get(key);
        try {
            const blob = await getCustomSfxStore()?.getItem(customId);
            return blob ? rememberUrl(key, blob) : null;
        } catch (e) {
            console.warn(LOG, 'custom sound read failed', e);
            return null;
        }
    }
    if (memoryUrls.has(key)) return memoryUrls.get(key);
    const st = getStore();
    if (!st) return null;
    try {
        const blob = await st.getItem(key);
        if (!blob) return null;
        const index = await loadIndex();
        index[key] = { ...index[key], t: Date.now(), size: index[key]?.size ?? blob.size ?? 0 };
        saveIndexSoon();
        return rememberUrl(key, blob);
    } catch (e) {
        console.warn(LOG, 'cache read failed', e);
        return null;
    }
}

async function putCachedAudio(key, blob) {
    const st = getStore();
    if (!st) return;
    try {
        await st.setItem(key, blob);
        const index = await loadIndex();
        index[key] = { ...index[key], t: Date.now(), size: blob.size ?? 0 };
        await pruneCache();
        saveIndexSoon();
    } catch (e) {
        console.warn(LOG, 'cache write failed', e);
    }
}

async function pruneCache() {
    const st = getStore();
    const index = await loadIndex();
    const limit = Math.max(10, Number(getSettings().audioCacheMB) || 300) * 1024 * 1024;
    let total = Object.values(index).reduce((a, v) => a + (v.size || 0), 0);
    if (total <= limit) return;
    // ⭐ favourites are never pruned
    const oldestFirst = Object.entries(index).filter(([, meta]) => !meta?.fav).sort((a, b) => a[1].t - b[1].t);
    for (const [key, meta] of oldestFirst) {
        if (total <= limit * 0.9) break;
        await st.removeItem(key).catch(() => {});
        delete index[key];
        total -= meta.size || 0;
    }
}

async function cacheStats() {
    const index = await loadIndex();
    const entries = Object.values(index);
    const bytes = entries.reduce((a, v) => a + (v.size || 0), 0);
    return { count: entries.length, mb: bytes / 1024 / 1024 };
}

async function clearAudioCache() {
    const index = await loadIndex();
    const favs = Object.fromEntries(Object.entries(index).filter(([, meta]) => meta?.fav));
    if (!Object.keys(favs).length) {
        await getStore()?.clear();
        storeIndex = {};
    } else {
        // keep ⭐ favourites, drop everything else
        const st = getStore();
        for (const key of Object.keys(index)) {
            if (favs[key]) continue;
            await st?.removeItem(key).catch(() => {});
        }
        storeIndex = favs;
        await st?.setItem(INDEX_KEY, storeIndex).catch(() => {});
    }
    for (const [key, url] of memoryUrls) {
        if (favs[key]) continue;
        URL.revokeObjectURL(url);
        memoryUrls.delete(key);
    }
}

// --- ⭐ 즐겨찾기: kept forever (never pruned, survives '전부 지우기'), listed across chats ---

function isFav(key) {
    return !!storeIndex?.[key]?.fav;
}

async function setFav(key, on, line = null) {
    const index = await loadIndex();
    if (!index[key]) {
        toastr.info('이 기기에는 이 음성이 없어서 즐겨찾기할 수 없어요.', 'MultiCast TTS');
        return false;
    }
    if (on) {
        const ctx = SillyTavern.getContext();
        index[key].fav = true;
        index[key].info ??= {
            speaker: line?.speaker || '?',
            text: String(line?.text ?? '').slice(0, 300),
            bot: currentBot()?.name || ctx.name2 || '',
            at: Date.now(),
        };
    } else {
        delete index[key].fav;
    }
    saveIndexSoon();
    return true;
}

async function downloadKey(key, name) {
    const blob = await getStore()?.getItem(key).catch(() => null);
    if (!blob) {
        toastr.info('이 기기에는 저장된 음성이 없어요.', 'MultiCast TTS');
        return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.mp3`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Who said it, in which bot — kept with the audio so voices from every chat can be listed. */
function noteClipInfo(key, line, bot = null) {
    if (!key || !line || isLocalSfxKey(key)) return;
    loadIndex().then((index) => {
        const meta = index[key];
        if (!meta || meta.info) return;
        const ctx = SillyTavern.getContext();
        meta.info = {
            speaker: line.speaker || '?',
            text: String(line.text ?? '').slice(0, 300),
            bot: bot ?? (currentBot()?.name || ctx.name2 || ''),
            at: meta.t || Date.now(),
        };
        saveIndexSoon();
    }).catch(() => {});
}

/** Fill in who/what for saved voices from a list of chat messages (this chat, or chats read from the server). */
function backfillFromMessages(messages, botName, index) {
    let filled = 0;
    for (const message of messages ?? []) {
        const root = message?.extra?.[MODULE_NAME];
        if (!root) continue;
        const variants = root.variants ?? (Array.isArray(root.script) ? { display: root } : {});
        for (const entry of Object.values(variants)) {
            for (const line of entry?.script ?? []) {
                const meta = line?.audioKey && index[line.audioKey];
                if (!meta || meta.info || isLocalSfxKey(line.audioKey)) continue;
                meta.info = { speaker: line.speaker || '?', text: String(line.text ?? '').slice(0, 300), bot: botName || '', at: meta.t || 0 };
                filled++;
            }
        }
    }
    return filled;
}

/** '예전 채팅 훑기': read every saved chat once and label the voices that were made before labels existed. */
async function scanAllChatsForVoices(onProgress) {
    const ctx = SillyTavern.getContext();
    const index = await loadIndex();
    const missing = () => Object.values(index).filter(m => !m.info).length;
    if (!missing()) return 0;
    const headers = ctx.getRequestHeaders();
    const post = async (url, body) => {
        const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
    };
    let filled = 0;
    const chars = ctx.characters ?? [];
    for (let c = 0; c < chars.length && missing(); c++) {
        const ch = chars[c];
        onProgress?.(`캐릭터 ${c + 1}/${chars.length} · ${ch.name}`);
        let list = [];
        try { list = Object.values(await post('/api/characters/chats', { avatar_url: ch.avatar, simple: true }) ?? {}); } catch { continue; }
        for (const item of list) {
            const file = String(item?.file_name ?? '').replace(/\.jsonl$/, '');
            if (!file) continue;
            try {
                const chat = await post('/api/chats/get', { ch_name: ch.name, file_name: file, avatar_url: ch.avatar });
                filled += backfillFromMessages(chat, ch.name, index);
            } catch { /* skip that chat */ }
            if (!missing()) break;
        }
    }
    for (const g of ctx.groups ?? []) {
        if (!missing()) break;
        onProgress?.(`그룹 · ${g.name}`);
        for (const id of g.chats ?? []) {
            try {
                const chat = await post('/api/chats/group/get', { id });
                filled += backfillFromMessages(chat, g.name, index);
            } catch { /* skip */ }
        }
    }
    saveIndexSoon();
    return filled;
}

/** Every saved voice on this device, from any bot: filter by bot · character · ⭐, search, play, keep, delete. */
async function openAllVoices({ favOnly = false } = {}) {
    const ctx = SillyTavern.getContext();
    const index = await loadIndex();
    backfillFromMessages(ctx.chat, currentBot()?.name || ctx.name2 || '', index); // this chat is already in memory
    saveIndexSoon();
    const $box = $(`
        <div class="vc_saved vc_ui">
            <div class="vc_saved_head"><b>모든 깡통의 대사 음성</b> <span class="vc_hint vc_all_count"></span>
                ${ctx.chat?.length ? '<span class="vc_btn vc_switch_list"><i class="fa-solid fa-list"></i><span>이 채팅만 보기</span></span>' : ''}</div>
            <div class="vc_saved_filters">
                <select class="vc_field vc_all_bot"><option value="">모든 깡통</option></select>
                <select class="vc_field vc_all_speaker"><option value="">모든 캐릭터</option></select>
                <input class="vc_field vc_saved_search" type="search" placeholder="대사 검색" />
                <label class="vc_check vc_saved_favonly"><input type="checkbox" class="vc_all_fav" /><span>⭐만</span></label>
            </div>
            <div class="vc_all_unknown vc_hint"></div>
            <div class="vc_saved_list"></div>
        </div>`);
    $box.find('.vc_all_fav').prop('checked', favOnly);
    const $list = $box.find('.vc_saved_list');
    const entries = () => Object.entries(index).filter(([, m]) => m?.info);
    const fillSelects = () => {
        const bot = String($box.find('.vc_all_bot').val() ?? '');
        const bots = [...new Set(entries().map(([, m]) => m.info.bot || '(알 수 없음)'))].sort();
        $box.find('.vc_all_bot').html('<option value="">모든 깡통</option>' + bots.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('')).val(bots.includes(bot) ? bot : '');
        const curBot = String($box.find('.vc_all_bot').val() ?? '');
        const who = String($box.find('.vc_all_speaker').val() ?? '');
        const speakers = [...new Set(entries().filter(([, m]) => !curBot || (m.info.bot || '(알 수 없음)') === curBot).map(([, m]) => m.info.speaker || '?'))].sort();
        $box.find('.vc_all_speaker').html('<option value="">모든 캐릭터</option>' + speakers.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('')).val(speakers.includes(who) ? who : '');
    };
    const renderUnknown = () => {
        const n = Object.values(index).filter(m => !m?.info).length;
        const $u = $box.find('.vc_all_unknown').empty();
        if (!n) return;
        $u.append(`예전에 만든 음성 ${n}개는 어느 대사인지 아직 몰라요. `);
        const $btn = $('<span class="vc_btn vc_all_scan"><i class="fa-solid fa-magnifying-glass"></i><span>예전 채팅 훑기</span></span>');
        $btn.on('click', async () => {
            $btn.addClass('disabled');
            const $st = $('<span class="vc_hint"> 훑는 중…</span>');
            $u.append($st);
            try {
                const got = await scanAllChatsForVoices(t => $st.text(` 훑는 중… ${t}`));
                toastr.success(`음성 ${got}개를 찾아서 정리했어요.`, 'MultiCast TTS');
            } catch (e) {
                toastr.error(String(e.message ?? e), 'MultiCast TTS');
            }
            fillSelects();
            render();
        });
        $u.append($btn);
    };
    const render = () => {
        renderUnknown();
        const bot = String($box.find('.vc_all_bot').val() ?? '');
        const who = String($box.find('.vc_all_speaker').val() ?? '');
        const fav = $box.find('.vc_all_fav').prop('checked');
        const q = String($box.find('.vc_saved_search').val() ?? '').trim().toLowerCase();
        const shown = entries()
            .filter(([, m]) => (!bot || (m.info.bot || '(알 수 없음)') === bot) && (!who || (m.info.speaker || '?') === who) && (!fav || m.fav)
                && (!q || `${m.info.text} ${m.info.speaker}`.toLowerCase().includes(q)))
            .sort((a, b) => (b[1].info.at || b[1].t || 0) - (a[1].info.at || a[1].t || 0));
        $box.find('.vc_all_count').text(`${shown.length}개`);
        if (!shown.length) {
            $list.html(`<div class="vc_empty">${fav ? '즐겨찾기한 음성이 없어요. ☆를 누르면 여기에 모여요.' : '보여줄 음성이 없어요.'}</div>`);
            return;
        }
        $list.empty();
        let lastBot = null;
        for (const [key, m] of shown.slice(0, 500)) {
            const info = m.info;
            const b = info.bot || '(알 수 없음)';
            if (!bot && b !== lastBot) {
                lastBot = b;
                $list.append($('<div class="vc_saved_group"></div>').text(b));
            }
            const $row = $(`
                <div class="vc_saved_row">
                    <div class="vc_icon_btn vc_clip_play fa-solid fa-play" data-key="${escapeHtml(key)}" title="듣기"></div>
                    <div class="vc_saved_text"><b></b> <span class="vc_all_text"></span></div>
                    <div class="vc_icon_btn vc_clip_fav ${m.fav ? 'vc_on fa-solid' : 'fa-regular'} fa-star" title="즐겨찾기 (시간이 지나도 안 지워져요)"></div>
                    <div class="vc_icon_btn vc_clip_dl fa-solid fa-download" title="mp3로 받기"></div>
                    <div class="vc_icon_btn vc_clip_del fa-solid fa-trash-can" title="이 음성 지우기"></div>
                </div>`);
            $row.find('b').text(info.speaker || '?');
            $row.find('.vc_all_text').text(info.text || '');
            $row.find('.vc_clip_play').on('click', () => playClip(key, { speaker: info.speaker }));
            $row.find('.vc_clip_dl').on('click', () => downloadKey(key, `${safeFileName(info.speaker)}_${safeFileName(info.text).slice(0, 20)}`));
            $row.find('.vc_clip_fav').on('click', async function () {
                const on = !m.fav;
                if (!(await setFav(key, on, { speaker: info.speaker, text: info.text }))) return;
                if (on) m.info.bot = info.bot; // keep the bot it came from
                $(this).toggleClass('vc_on fa-solid', on).toggleClass('fa-regular', !on);
            });
            $row.find('.vc_clip_del').on('click', async () => {
                const ok = await ctx.Popup.show.confirm('MultiCast TTS', `${m.fav ? '⭐ 즐겨찾기한 음성이에요. ' : ''}이 음성을 지울까요? 다시 들으면 새로 만들어져요(크레딧 사용).`);
                if (!ok) return;
                await deleteClip(key);
                fillSelects();
                render();
            });
            $list.append($row);
        }
        if (shown.length > 500) $list.append('<div class="vc_hint">최근 500개까지 보여요. 깡통이나 캐릭터를 골라서 좁혀보세요.</div>');
        if (clipPlayKey) setClipPlaying(clipPlayKey);
    };
    $box.find('.vc_all_bot').on('change', () => { fillSelects(); render(); });
    $box.find('.vc_all_speaker, .vc_all_fav').on('change', render);
    $box.find('.vc_saved_search').on('input', render);
    fillSelects();
    render();
    themeProof($box[0]);
    const popup = new ctx.Popup($box, ctx.POPUP_TYPE.TEXT, '', { okButton: '닫기', wide: true, allowVerticalScrolling: true, leftAlign: true });
    popup.dlg?.classList.add('vc_editor_popup');
    let switchTo = null;
    $box.find('.vc_switch_list').on('click', () => { switchTo = 'chat'; popup.completeCancelled?.(); });
    await popup.show();
    if (clipPlayKey) stopPlayback();
    if (switchTo === 'chat') setTimeout(openSavedList, 50);
}

function openFavList() {
    return openAllVoices({ favOnly: true });
}

function audioCacheKey(text, voiceId, model, stability, similarity) {
    const raw = `${model}|${voiceId}|${stability}|${similarity}|${text}`;
    // two different 32-bit hashes + length → collision-safe enough for a local cache
    let h2 = 0;
    for (let i = 0; i < raw.length; i++) h2 = (Math.imul(h2, 31) + raw.charCodeAt(i)) | 0;
    return `a_${hashString(raw)}_${(h2 >>> 0).toString(36)}_${raw.length}`;
}

/**
 * @returns {Promise<{url: string, key: string}>}
 * @param {boolean} [fresh] skip the cache and store as a separate take (for "make a new take")
 */
let generationEpoch = 0;
let generationPaused = false;
let activeGenerationRequests = 0;
const generationQueues = new Set();

class GenerationStopped extends Error {
    constructor() { super('음성 생성이 중지되어 있어요. 설정에서 생성 다시 허용을 눌러 주세요.'); }
}

function updateGenerationUI() {
    $('#voice_cast_generation_toggle').text(generationPaused ? '생성 다시 허용' : '음성 생성 중지');
    $('#voice_cast_generation_status').text(generationPaused
        ? (activeGenerationRequests
            ? '⏸ 생성 중지 중 · 이미 요청한 ' + activeGenerationRequests + '개는 끝나면 저장돼요 (환불 안 됨)'
            : '⏸ 생성 중지 중 · 저장된 음성만 재생돼요')
        : (activeGenerationRequests ? '음성 만드는 중 · ' + activeGenerationRequests + '개' : ''));
}

function stopGeneration() {
    generationPaused = true;
    generationEpoch++;
    for (const cancel of generationQueues) cancel();
    updateGenerationUI();
}

function resumeGeneration() {
    generationPaused = false;
    updateGenerationUI();
}

function requireGeneration(epoch) {
    if (generationPaused || epoch !== generationEpoch) throw new GenerationStopped();
}

const audioInflight = new Map(); // cacheKey -> Promise (preload + play never pay twice for one line)

/** Stability/similarity for a line: the speaker's cast row can override the global sliders. */
function voiceSettingsFor(line) {
    const s = getSettings();
    const entry = line ? findCastEntry(line.speaker) : null;
    const num = (v, d) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
    return {
        // a stability set on the cast row wins; otherwise the emotional range nudges it (steadier = calmer)
        stability: num(entry?.stability, rangeStability(entry, Number(s.stability))),
        similarity: num(entry?.similarity, Number(s.similarity)),
    };
}

async function synthesize(text, voiceId, opts = {}) {
    if (opts.localSfx) {
        const key = SFX_KEY_PREFIX + opts.localSfx;
        return { url: await getCachedAudio(key), key };
    }
    if (opts.keepAsMusic && voiceId === MUSICGEN_VOICE) {
        return ensureAutoMusic(opts.keepAsMusic, { generationToken: opts.generationToken ?? generationEpoch, generationActive: opts.generationActive });
    }
    const s = getSettings();
    const fresh = !!opts.fresh;
    const baseKeyPreview = `${s.model}|${voiceId}|${opts.stability ?? s.stability}|${opts.similarity ?? s.similarity}|${text}`;
    if (!fresh && audioInflight.has(baseKeyPreview)) return audioInflight.get(baseKeyPreview);
    const p = synthesizeInner(text, voiceId, { ...opts, generationToken: opts.generationToken ?? generationEpoch });
    if (!fresh) {
        audioInflight.set(baseKeyPreview, p);
        p.finally(() => audioInflight.delete(baseKeyPreview)).catch(() => {});
    }
    return p;
}

async function synthesizeInner(text, voiceId, { fresh = false, stability: stabOverride, similarity: simOverride, generationToken = generationEpoch, generationActive = () => true, measure = false } = {}) {
    const s = getSettings();
    let stability = Number(stabOverride ?? s.stability);
    const similarity = Number(simOverride ?? s.similarity);
    if (modelInfo(s.model).snapStability) {
        // eleven_v3 only accepts 0.0 / 0.5 / 1.0
        stability = [0, 0.5, 1].reduce((a, b) => (Math.abs(b - stability) < Math.abs(a - stability) ? b : a));
    }

    const provider = providerOf(voiceId);
    const baseKey = provider === 'sfxgen' ? audioCacheKey(text, voiceId, 'sound', 0, 0)
        : provider === 'musicgen' ? audioCacheKey(text, voiceId, 'music', 0, 0)
        : provider === 'gemini' ? audioCacheKey(text, voiceId, String(s.geminiModel).trim(), 0, 0)
        : provider === 'minimax' ? audioCacheKey(text, voiceId, String(s.minimaxModel).trim(), 0, 0)
        : provider === 'fish' ? audioCacheKey(text, voiceId, `${String(s.fishModel).trim()}|${s.fishLatency}`, 0, 0)
        : audioCacheKey(text, voiceId, s.model, stability, similarity);
    const cacheKey = fresh ? `${baseKey}_t${Date.now().toString(36)}` : baseKey;
    if (!fresh) {
        const cached = await getCachedAudio(cacheKey);
        if (cached) return { url: cached, key: cacheKey };
    }

    requireGeneration(generationToken);
    if (!generationActive()) throw new GenerationStopped();
    const { getRequestHeaders } = SillyTavern.getContext();
    activeGenerationRequests++;
    updateGenerationUI();
    try {
        if (provider !== 'elevenlabs') {
            const blob = provider === 'sfxgen' ? await synthesizeSfxGen(text)
                : provider === 'musicgen' ? await synthesizeMusicGen(text)
                : provider === 'fish' ? await synthesizeFish(text, voiceId)
                : await synthesizeOther(provider, text, voiceId);
            await putCachedAudio(cacheKey, blob);
            if (measure) noteLoudness(voiceId, blob);
            return { url: rememberUrl(cacheKey, blob), key: cacheKey };
        }
        const response = await fetch('/api/speech/elevenlabs/synthesize', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                voiceId,
                request: {
                    model_id: s.model,
                    text,
                    voice_settings: {
                        stability,
                        similarity_boost: similarity,
                    },
                },
            }),
        });
        if (!response.ok) {
            throw new Error(`ElevenLabs 요청 실패 (HTTP ${response.status}). 실리태번 서버 콘솔을 확인해 주세요. (402 payment_required면 무료 플랜에서 못 쓰는 목소리예요)`);
        }
        const blob = await response.blob();
        await putCachedAudio(cacheKey, blob);
        if (measure) noteLoudness(voiceId, blob);
        return { url: rememberUrl(cacheKey, blob), key: cacheKey };
    } finally {
        activeGenerationRequests--;
        updateGenerationUI();
    }
}

// --- Voice services. ElevenLabs voice ids are stored bare (as they always were); the others carry a prefix,
//     so one cast can mix services and a saved voice id says by itself where it has to be made.
const GEMINI_PREFIX = 'gemini:';
const MINIMAX_PREFIX = 'minimax:';
const FISH_PREFIX = 'fish:';

// --- MultiCast Sound (optional server plugin) --------------------------------
// SillyTavern's server has no route to ElevenLabs' sound-effect model; the plugin adds one and reads the key
// on the server. Without the plugin nothing here runs and no request is made.
const SOUND_PLUGIN = '/api/plugins/multicast-sound';
const SFXGEN_VOICE = 'sfxgen:model'; // stands in for a voice id on sound lines made by the sound-effect model
const SFXGEN_LOOP_SECONDS = 12;
const MUSICGEN_VOICE = 'musicgen:model'; // stands in for a voice id on music made by the music model
const soundPlugin = { state: 'unknown', version: '', key: false, hf: false, fish: false, features: [] }; // unknown | ready | none
let musicGenLast = null; // { text, cost } of the music made last
let sfxGenLast = null; // { text, cost } of the sound made last — the credits ElevenLabs reported for it

function sfxGenReady() {
    return soundPlugin.state === 'ready' && soundPlugin.key && getSettings().sfxEngine !== false;
}

/** Ask the server whether the plugin is there. Only runs when the user asks, or when it was found before. */
async function probeSoundPlugin() {
    try {
        const { getRequestHeaders } = SillyTavern.getContext();
        const response = await fetch(`${SOUND_PLUGIN}/probe`, { method: 'POST', headers: getRequestHeaders(), body: '{}' });
        const json = response.ok ? await response.json() : null;
        if (json?.ok && Array.isArray(json.features) && json.features.includes('sfx')) {
            Object.assign(soundPlugin, { state: 'ready', version: String(json.version ?? ''), key: !!json.key, hf: !!json.hf, fish: !!json.fish, features: json.features.map(String) });
        } else {
            Object.assign(soundPlugin, { state: 'none', version: '', key: false, fish: false, features: [] });
        }
    } catch {
        Object.assign(soundPlugin, { state: 'none', version: '', key: false, fish: false, features: [] });
    }
    const s = getSettings();
    const seen = soundPlugin.state === 'ready';
    if (!!s.soundPluginSeen !== seen) {
        s.soundPluginSeen = seen;
        save();
    }
    syncSoundPluginUI();
    return soundPlugin.state;
}

function syncFishUI() {
    const $st = $('#voice_cast_fish_status');
    if (!$st.length) return;
    const blocked = fishBlocker();
    $st.text(soundPlugin.state === 'unknown' ? '플러그인 확인 중…' : blocked ? `⚠️ ${blocked}` : `✅ 키 저장됨 · MultiCast Sound v${soundPlugin.version}`);
    $('#voice_cast_fish_key_clear').toggle(!!soundPlugin.fish);
}

/** Fish Audio settings: key (kept on the server), model, quality, typed voices, public voice search. */
function bindFishUI(reloadVoicesSoon) {
    const s = getSettings();
    const note = (msg, kind = 'info') => toastr[kind](msg, 'MultiCast TTS', { timeOut: 5000 });
    const refresh = async () => { await probeSoundPlugin(); syncFishUI(); };
    $('#voice_cast_fish_on').on('change', function () { if (this.checked) refresh(); });
    if (s.fishOn) refresh(); else syncFishUI();

    const saveKey = async (key) => {
        await probeSoundPlugin();
        if (!fishPluginReady()) { syncFishUI(); note(fishBlocker() || 'MultiCast Sound 플러그인이 필요해요.', 'warning'); return; }
        try {
            fishListWarned = false;
            const response = await fishPost('/fish/key', { key });
            const json = await response.json().catch(() => ({}));
            if (!response.ok) {
                note(response.status === 400 && key ? 'Fish Audio가 이 키를 받아주지 않아요. 키를 다시 복사해서 넣어 주세요.' : `키 저장 실패 (HTTP ${response.status}). ${String(json?.error ?? '')}`, 'error');
                return;
            }
            $('#voice_cast_fish_key').val('');
            if (!key) note('Fish Audio 키를 지웠어요.');
            else if (json.valid === true) note(`Fish Audio 키를 저장했어요.${json.credit !== null && json.credit !== undefined ? ` 남은 API 크레딧: $${Number(json.credit).toFixed(2)}` : ''}`, 'success');
            else note('키를 저장했어요. (Fish Audio에 확인은 못 했어요. 목소리 목록이 불러와지면 된 거예요)');
            await refresh();
            reloadVoicesSoon();
        } catch (e) {
            console.warn(LOG, 'Fish key save failed', e);
            note('키 저장 중에 연결이 끊겼어요. 다시 눌러 주세요.', 'error');
        }
    };
    $('#voice_cast_fish_key_save').on('click', () => {
        const key = String($('#voice_cast_fish_key').val() ?? '').trim();
        if (!key) { note('키를 먼저 붙여넣어 주세요.', 'warning'); return; }
        saveKey(key);
    });
    $('#voice_cast_fish_key_clear').on('click', async () => {
        const { Popup } = SillyTavern.getContext();
        if (await Popup.show.confirm('Fish Audio 키 지우기', '실리태번 서버에 저장된 Fish Audio 키를 지울까요?')) saveKey('');
    });

    const FISH_LISTED = ['s3-pro', 's3-pro-free', 'drama-3', 's2.1-pro'];
    const listed = FISH_LISTED.includes(s.fishModel);
    $('#voice_cast_fish_model').val(listed ? s.fishModel : '__custom__').on('change', function () {
        const custom = this.value === '__custom__';
        $('#voice_cast_fish_model_custom').toggle(custom);
        if (!custom) { s.fishModel = String(this.value); save(); }
        else $('#voice_cast_fish_model_custom').trigger('focus');
    });
    $('#voice_cast_fish_model_custom').val(listed ? '' : (s.fishModel ?? '')).toggle(!listed).on('input', function () {
        s.fishModel = String(this.value).trim() || defaultSettings.fishModel;
        save();
    });
    $('#voice_cast_fish_latency').val(s.fishLatency ?? 'normal').on('change', function () { s.fishLatency = String(this.value); save(); });
    $('#voice_cast_fish_voices').val(s.fishVoices ?? '').on('input', function () { s.fishVoices = String(this.value); save(); reloadVoicesSoon(); });

    // public voice library: find by name, listen, add to the lines above
    let previewAudio = null;
    const search = async () => {
        const query = String($('#voice_cast_fish_search').val() ?? '').trim();
        const $box = $('#voice_cast_fish_results').empty();
        if (!query) return;
        if (soundPlugin.state === 'unknown') await probeSoundPlugin();
        const blocked = fishBlocker();
        if (blocked) { note(blocked, 'warning'); return; }
        $box.text('찾는 중…');
        try {
            const response = await fishPost('/fish/voices', { query });
            const json = await response.json().catch(() => ({}));
            $box.empty();
            if (!response.ok) { $box.text(`찾기 실패 (HTTP ${response.status}). ${String(json?.error ?? '')}`); return; }
            const voices = json.voices ?? [];
            if (!voices.length) { $box.text('찾은 목소리가 없어요.'); return; }
            for (const v of voices) {
                const $row = $('<div class="vc_fish_result"><span class="vc_fish_result_name"></span><i class="fa-solid fa-play vc_fish_result_play" title="미리 듣기"></i><div class="vc_btn vc_fish_result_add"><span>추가</span></div></div>');
                $row.find('.vc_fish_result_name').text([v.title, v.author ? `· ${v.author}` : '', (v.languages ?? []).length ? `· ${v.languages.join('/')}` : ''].filter(Boolean).join(' '));
                $row.find('.vc_fish_result_play').toggle(!!v.preview).on('click', () => {
                    try { previewAudio?.pause(); } catch { /* ignore */ }
                    previewAudio = new Audio(v.preview);
                    previewAudio.play().catch(() => note('미리 듣기를 재생하지 못했어요.', 'warning'));
                });
                $row.find('.vc_fish_result_add').on('click', () => {
                    const have = String(s.fishVoices ?? '');
                    if (have.includes(v.id)) { note('이미 추가된 목소리예요.'); return; }
                    const name = String(v.title ?? '').replace(/[=\n]/g, ' ').trim() || v.id.slice(0, 8);
                    s.fishVoices = (have.trim() ? `${have.trim()}\n` : '') + `${name}=${v.id}`;
                    $('#voice_cast_fish_voices').val(s.fishVoices);
                    save();
                    reloadVoicesSoon();
                    note(`"${name}" 목소리를 추가했어요. 캐스트의 목소리 칸에서 고를 수 있어요.`, 'success');
                });
                $box.append($row);
            }
        } catch (e) {
            console.warn(LOG, 'Fish voice search failed', e);
            $box.text('찾는 중에 연결이 끊겼어요.');
        }
    };
    $('#voice_cast_fish_search_go').on('click', search);
    $('#voice_cast_fish_search').on('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
}

function syncSoundPluginUI() {
    syncFishUI();
    const $status = $('#voice_cast_sfxgen_status');
    if (!$status.length) return;
    const text = soundPlugin.state === 'ready'
        ? (soundPlugin.key ? `✅ 연결됨 · MultiCast Sound v${soundPlugin.version}` : '⚠️ 플러그인은 있는데 실리태번에 저장된 ElevenLabs 키가 없어요. 🔑 시작하기에서 키를 넣어 주세요.')
        : soundPlugin.state === 'none'
            ? '플러그인을 찾지 못했어요. plugins 폴더에 넣고, config.yaml에서 enableServerPlugins를 true로 바꾼 뒤 실리태번 서버를 다시 켜 주세요.'
            : 'MultiCast Sound 플러그인을 깔았다면 눌러서 확인해요. 안 깔았으면 그대로 두면 돼요.';
    $status.text(text);
    $('#voice_cast_sfxgen_block').toggle(soundPlugin.state === 'ready');
    syncBgmMaker();
    songSync();
}

/** What is sent for a sound line: its name, plus how it should be made ("~loop", "~4s"). */
function sfxGenText(line) {
    const fx = parseSfx(line?.text);
    const bed = sfxIsBed(line, fx);
    // a set length is billed by the second and is far cheaper than letting the model choose one
    const oneOff = Math.min(10, Math.max(0, Math.round(Number(getSettings().sfxGenSeconds) || 0)));
    const seconds = fx.seconds > 0 ? Math.min(22, Math.max(3, Math.round(fx.seconds))) : (bed ? SFXGEN_LOOP_SECONDS : oneOff);
    return `${fx.name}${bed ? ' ~loop' : ''}${seconds ? ` ~${seconds}s` : ''}`;
}

const MUSIC_LENGTHS = [10, 15, 30, 60, 120];
const MUSIC_DEFAULT_SECONDS = 10;

function musicGenReady() {
    return soundPlugin.state === 'ready' && soundPlugin.key && soundPlugin.features.includes('music');
}

/** What is sent for a piece of music: the description, then its length and whether it may have a singer. */
function musicGenText(row) {
    const prompt = String(row?.text ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, DIRECT_MAX_CHARS);
    const seconds = MUSIC_LENGTHS.includes(Number(row?.secs)) ? Number(row.secs) : MUSIC_DEFAULT_SECONDS;
    return `${prompt} ~${seconds}s${row?.vocal ? ' ~vocal' : ''}`;
}

async function synthesizeMusicGen(text) {
    const vocal = / ~vocal$/.test(text);
    const seconds = Number(/ ~(\d+)s(?: ~vocal)?$/.exec(text)?.[1] ?? 30);
    const prompt = text.replace(/ ~\d+s(?: ~vocal)?$/, '').trim();
    const { getRequestHeaders } = SillyTavern.getContext();
    const response = await fetch(`${SOUND_PLUGIN}/music`, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ prompt, seconds, instrumental: !vocal }) });
    if (!response.ok) {
        let info = {};
        try { info = await response.json(); } catch { /* not JSON */ }
        const detail = String(info?.error ?? '').slice(0, 200);
        const hint = response.status === 404 ? ' MultiCast Sound 플러그인을 1.1.0 이상으로 업데이트해 주세요 (음악은 1.1.0부터 돼요).'
            : response.status === 401 ? ' ElevenLabs 키를 확인해 주세요.'
            : response.status === 402 ? ' 크레딧이 모자라거나 요금제에서 안 되는 기능이에요.'
            : response.status === 429 ? ' 다른 음악을 만드는 중이에요. 끝난 뒤에 다시 눌러 주세요.'
            : info?.suggestion ? ` 이렇게 바꿔 보세요: ${String(info.suggestion).slice(0, 300)}`
            : '';
        throw new Error(`음악 만들기 실패 (HTTP ${response.status}).${detail ? ` ${detail}` : ''}${hint}`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error('음악 모델이 빈 소리를 돌려줬어요.');
    const cost = Number(response.headers.get('X-Character-Cost'));
    musicGenLast = { text, cost: Number.isFinite(cost) && cost > 0 ? cost : null };
    return blob;
}

async function synthesizeSfxGen(text) {
    const loop = / ~loop\b/.test(text);
    const seconds = Number(/ ~(\d+)s\b/.exec(text)?.[1] ?? 0);
    const name = text.replace(/ ~loop\b| ~\d+s\b/g, '').trim();
    const body = { text: name };
    if (loop) body.loop = true;
    if (seconds > 0) body.duration_seconds = seconds;
    const { getRequestHeaders } = SillyTavern.getContext();
    const send = () => fetch(`${SOUND_PLUGIN}/sfx`, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(body) });
    let response = await send();
    if (response.status === 429) { // the plugin makes a few at a time
        await sleep(1500);
        response = await send();
    }
    if (!response.ok) {
        let detail = '';
        try { detail = String((await response.json())?.error ?? '').slice(0, 200); } catch { /* not JSON */ }
        if (response.status === 404) Object.assign(soundPlugin, { state: 'none', version: '', key: false });
        const hint = response.status === 404 ? ' MultiCast Sound 플러그인이 꺼졌어요. 🔔 효과음 탭에서 다시 확인해 주세요.'
            : response.status === 401 ? ' ElevenLabs 키를 확인해 주세요.'
            : response.status === 402 ? ' 크레딧이 모자라거나 요금제에서 안 되는 기능이에요.'
            : '';
        throw new Error(`효과음 만들기 실패 (HTTP ${response.status}).${detail ? ` ${detail}` : ''}${hint}`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error('효과음 모델이 빈 소리를 돌려줬어요.');
    const cost = Number(response.headers.get('X-Character-Cost'));
    sfxGenLast = { text, cost: Number.isFinite(cost) && cost > 0 ? cost : null };
    return blob;
}
function providerOf(voiceId) {
    const id = String(voiceId ?? '');
    return id === SFXGEN_VOICE ? 'sfxgen' : id === MUSICGEN_VOICE ? 'musicgen' : id.startsWith(GEMINI_PREFIX) ? 'gemini' : id.startsWith(MINIMAX_PREFIX) ? 'minimax' : id.startsWith(FISH_PREFIX) ? 'fish' : 'elevenlabs';
}
const PROVIDER_LABEL = { elevenlabs: 'ElevenLabs', gemini: 'Gemini', minimax: 'MiniMax', fish: 'Fish Audio', sfxgen: '효과음 모델', musicgen: '음악 모델' };
let lastElevenError = null; // why the ElevenLabs list failed the last time (the other services may still have loaded)

/** Gemini / MiniMax through SillyTavern's server (it adds the saved key). Returns the audio blob. */
async function synthesizeOther(provider, text, voiceId) {
    const s = getSettings();
    const { getRequestHeaders } = SillyTavern.getContext();
    const gemini = provider === 'gemini';
    const response = await fetch(gemini ? '/api/google/generate-native-tts' : '/api/minimax/generate-voice', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(gemini
            ? { text, voice: voiceId.slice(GEMINI_PREFIX.length), model: String(s.geminiModel).trim(), ...geminiRoute() }
            : { text, voiceId: voiceId.slice(MINIMAX_PREFIX.length), model: String(s.minimaxModel).trim(), apiHost: String(s.minimaxHost).trim() || 'https://api.minimax.io', format: 'mp3' }),
    });
    if (!response.ok) {
        let detail = '';
        try { detail = String((await response.json())?.error ?? '').slice(0, 200); } catch { /* not JSON */ }
        const name = PROVIDER_LABEL[provider];
        const hint = response.status === 404 ? ' 이 실리태번 버전에는 이 기능이 없어요. 실리태번을 업데이트해 주세요.'
            : gemini ? ' 🔑 시작하기에서 Google AI Studio 키와 모델 이름을 확인해 주세요.'
            : ' 🔑 시작하기에서 MiniMax 키 · 서버 · 모델 · 목소리 ID를 확인해 주세요.';
        throw new Error(`${name} 요청 실패 (HTTP ${response.status}).${detail ? ` ${detail}` : ''}${hint}`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error(`${PROVIDER_LABEL[provider]}가 빈 음성을 돌려줬어요.`);
    return blob;
}

// --- Fish Audio (through the MultiCast Sound plugin: SillyTavern's server has no route for it) ---

function fishPluginReady() {
    return soundPlugin.state === 'ready' && soundPlugin.features.includes('fish');
}

/** Why Fish Audio can't be used right now, in the user's words ('' when it can). */
function fishBlocker() {
    if (soundPlugin.state === 'unknown') return '';
    if (soundPlugin.state !== 'ready') return 'MultiCast Sound 플러그인을 찾지 못했어요. Fish Audio는 플러그인이 있어야 써요.';
    if (!soundPlugin.features.includes('fish')) return `MultiCast Sound 플러그인이 예전 버전(v${soundPlugin.version})이에요. 1.3.0 이상으로 업데이트하고 실리태번 서버를 다시 켜 주세요.`;
    if (!soundPlugin.fish) return 'Fish Audio 키가 아직 없어요. 🔑 시작하기 → Fish Audio 쓰기에서 키를 저장해 주세요.';
    return '';
}

async function fishPost(route, body, signal = undefined) {
    const { getRequestHeaders } = SillyTavern.getContext();
    return fetch(`${SOUND_PLUGIN}${route}`, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(body), signal });
}

async function synthesizeFish(text, voiceId) {
    const s = getSettings();
    if (soundPlugin.state === 'unknown') await probeSoundPlugin();
    const blocked = fishBlocker();
    if (blocked) throw new Error(blocked);
    const response = await fishPost('/fish/tts', { text, voice: voiceId.slice(FISH_PREFIX.length), model: String(s.fishModel).trim() || defaultSettings.fishModel, latency: s.fishLatency });
    if (!response.ok) {
        let detail = '';
        try { detail = String((await response.json())?.error ?? '').slice(0, 200); } catch { /* not JSON */ }
        const hint = response.status === 401 ? ' Fish Audio 키를 다시 확인해 주세요.'
            : response.status === 402 ? ' Fish Audio API 크레딧이 없어요. fish.audio에서 충전하거나, 🔑 시작하기에서 Fish Audio 모델을 s3-pro-free(무료)로 바꿔 보세요.'
            : response.status === 404 ? ' 플러그인을 1.3.0 이상으로 업데이트하고 서버를 다시 켜 주세요.'
            : response.status === 429 ? ' 요청이 몰렸어요. 잠시 뒤에 다시 눌러 주세요.' : '';
        throw new Error(`Fish Audio 요청 실패 (HTTP ${response.status}).${detail ? ` ${detail}` : ''}${hint}`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error('Fish Audio가 빈 음성을 돌려줬어요.');
    return blob;
}

/** Voices written by hand ("name=id" per line): the way to use one from Fish's public library. */
function fishTypedVoices() {
    return String(getSettings().fishVoices ?? '').split('\n').map(l => l.trim()).filter(Boolean).map((l) => {
        const i = l.indexOf('=');
        // a pasted fish.audio link works too: the id is its last part
        const id = ((i >= 0 ? l.slice(i + 1) : l).trim().match(/[A-Za-z0-9_-]{8,64}\/?$/)?.[0] ?? '').replace(/\/$/, '');
        const name = (i >= 0 ? l.slice(0, i) : '').trim() || id.slice(0, 8);
        return id ? { id: FISH_PREFIX + id, name, gender: '', category: 'Fish Audio', preview: '' } : null;
    }).filter(Boolean);
}

/** The user's own Fish voices (cloned or saved there) plus the typed ones. */
let fishListWarned = false; // the notice about a failed list is shown once per page load
async function fetchFishVoices() {
    if (soundPlugin.state === 'unknown') await probeSoundPlugin();
    const typed = fishTypedVoices();
    if (fishBlocker()) return typed;
    const s = getSettings();
    let mine;
    // Fish Audio's "my voices" list can be slow or fail while the key is fine: it gets a few seconds,
    // and when it does not answer, the list from last time is used (voices added by hand never depend on it).
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 6000);
    try {
        const response = await fishPost('/fish/voices', {}, abort.signal);
        if (!response.ok) {
            const err = new Error(`HTTP ${response.status}`);
            err.status = response.status;
            throw err;
        }
        mine = ((await response.json())?.voices ?? []).filter(v => v?.id).map(v => ({
            id: FISH_PREFIX + v.id,
            name: String(v.title ?? v.id),
            gender: '',
            category: ['Fish Audio', ...(v.languages ?? [])].join(' · '),
            preview: String(v.preview ?? ''),
        }));
        const keep = mine.slice(0, 200);
        if (JSON.stringify(keep) !== JSON.stringify(s.fishMine ?? [])) {
            s.fishMine = keep;
            save();
        }
    } catch (e) {
        console.warn(LOG, 'Fish Audio own voice list failed — using the list from last time', e);
        mine = Array.isArray(s.fishMine) ? s.fishMine.filter(v => v?.id) : [];
        // a slow answer is Fish Audio being slow, not something the user can fix: no notice for that
        if (!fishListWarned && e?.name !== 'AbortError') {
            fishListWarned = true;
            const refused = e?.status === 401 || e?.status === 403;
            const why = e?.status ? `HTTP ${e.status}` : '연결 오류';
            toastr.warning(refused
                ? `Fish Audio가 저장된 키를 받아주지 않아요 (${why}). 🔑 시작하기 → Fish Audio 쓰기에서 키를 다시 넣어 주세요.`
                : `Fish Audio에서 내 목소리 목록을 못 받아왔어요 (${why}). 키는 그대로 저장돼 있고, 추가해 둔 목소리는 그대로 쓸 수 있어요.`,
            'MultiCast TTS', { timeOut: 8000 });
        }
    } finally {
        clearTimeout(timer);
    }
    const seen = new Set(mine.map(v => v.id));
    return [...mine, ...typed.filter(v => !seen.has(v.id))];
}

/** Which Google key the server uses. Vertex takes its sign-in mode, region and project from SillyTavern's own Vertex AI settings. */
function geminiRoute() {
    if (getSettings().geminiApi !== 'vertexai') return { api: 'makersuite' };
    const cc = SillyTavern.getContext().chatCompletionSettings ?? {};
    const out = { api: 'vertexai', vertexai_auth_mode: cc.vertexai_auth_mode || 'express', vertexai_region: cc.vertexai_region || 'us-central1' };
    if (cc.vertexai_express_project_id) out.vertexai_express_project_id = cc.vertexai_express_project_id;
    return out;
}

async function fetchGeminiVoices() {
    const { getRequestHeaders } = SillyTavern.getContext();
    const response = await fetch('/api/google/list-native-voices', { method: 'POST', headers: getRequestHeaders(), body: '{}' });
    if (!response.ok) {
        const err = new Error(`HTTP ${response.status}`);
        err.status = response.status;
        throw err;
    }
    const json = await response.json();
    return (json.voices ?? []).filter(v => v?.voice_id).map(v => ({
        id: GEMINI_PREFIX + v.voice_id,
        name: String(v.name ?? v.voice_id),
        gender: '',
        category: ['Gemini', v.description].filter(Boolean).join(' · '),
        preview: '',
    }));
}

/** MiniMax has no voice list here: the user writes the voice ids they use ("name=id" per line). */
function minimaxVoices() {
    return String(getSettings().minimaxVoices ?? '').split('\n').map(l => l.trim()).filter(Boolean).map((l) => {
        const i = l.indexOf('=');
        const id = (i >= 0 ? l.slice(i + 1) : l).trim();
        const name = (i >= 0 ? l.slice(0, i) : l).trim() || id;
        return id ? { id: MINIMAX_PREFIX + id, name, gender: '', category: 'MiniMax', preview: '' } : null;
    }).filter(Boolean);
}

/** Every voice the user can pick. ElevenLabs failing is only an error when nothing else is set up. */
async function fetchVoices() {
    const s = getSettings();
    const out = [];
    lastElevenError = null;
    try {
        out.push(...await fetchElevenVoices());
    } catch (e) {
        lastElevenError = e;
    }
    if (s.geminiOn) {
        try {
            out.push(...await fetchGeminiVoices());
        } catch (e) {
            console.warn(LOG, 'Gemini voice list failed', e);
            toastr.warning(`Gemini 목소리 목록을 못 불러왔어요 (${e?.status ? `HTTP ${e.status}` : '연결 오류'}). 실리태번을 최신 버전으로 업데이트해 주세요.`, 'MultiCast TTS', { timeOut: 8000 });
        }
    }
    if (s.minimaxOn) out.push(...minimaxVoices());
    if (s.fishOn) {
        try {
            out.push(...await fetchFishVoices());
        } catch (e) {
            console.warn(LOG, 'Fish Audio voice list failed', e);
            out.push(...fishTypedVoices());
            toastr.warning(`Fish Audio 목소리 목록을 못 불러왔어요 (${e?.status ? `HTTP ${e.status}` : '연결 오류'}). 키와 플러그인을 확인해 주세요.`, 'MultiCast TTS', { timeOut: 8000 });
        }
    }
    if (lastElevenError && !out.length) throw lastElevenError;
    return out;
}

async function fetchElevenVoices() {
    const { getRequestHeaders } = SillyTavern.getContext();
    const response = await fetch('/api/speech/elevenlabs/voices', {
        method: 'POST',
        headers: getRequestHeaders({ omitContentType: true }),
    });
    if (!response.ok) {
        const err = new Error(`HTTP ${response.status}`);
        err.status = response.status;
        throw err;
    }
    const json = await response.json();
    return (json.voices ?? []).map(v => ({
        id: v.voice_id,
        name: v.name,
        gender: v.labels?.gender ?? '',
        category: v.category ?? '',
        preview: v.preview_url ?? '',
    }));
}

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

let session = 0;
let currentAudio = null;
let playingMessageId = null;

function setButtonState(messageId, playing) {
    const $btn = $(`.mes[mesid="${messageId}"] .vc_play_btn`);
    $btn.toggleClass('vc_playing', playing)
        .toggleClass('fa-volume-high', !playing)
        .toggleClass('fa-stop', playing)
        .attr('title', playing ? 'MultiCast TTS 정지' : 'MultiCast TTS 재생 (Shift+클릭: 다시 분류)');
}

// --- Status pill next to the speaker name (shows what MultiCast TTS is doing) ---

const statusTimers = new Map();

/**
 * @param {number|null} messageId
 * @param {string|null} html  null removes the pill
 * @param {'busy'|'play'|'done'|'error'} [state]
 */
function setStatus(messageId, html, state = 'busy') {
    if (messageId === null || messageId === undefined) return;
    clearTimeout(statusTimers.get(messageId));
    const $mes = $(`#chat .mes[mesid="${messageId}"]`);
    let $pill = $mes.find('.vc_status');
    if (!html) {
        $pill.remove();
        return;
    }
    if (!$pill.length) {
        $pill = $('<span class="vc_status" title="MultiCast TTS — 클릭하면 정지"></span>');
        const $anchor = $mes.find('.ch_name .name_text').first();
        if ($anchor.length) $anchor.parent().append($pill);
        else $mes.find('.mes_block').first().prepend($pill);
    }
    $pill.attr('data-state', state).html(html);
    if (state === 'done' || state === 'error') {
        statusTimers.set(messageId, setTimeout(() => $pill.remove(), state === 'error' ? 6000 : 1500));
    }
}

// --- Highlight the line being spoken (CSS Custom Highlight API; no DOM changes) ---

const HL_NAME = 'voice-cast-current';

let currentHlName = HL_NAME;

// 🎯 따라가기: the chat keeps the line being read in view
let readingSpot = null;     // Range of the line being read (from the highlight)
let readingMessageId = null; // its message (one-line playback such as ⏯ "go on" doesn't set playingMessageId)
let readingRanges = [];     // all pieces of that line
let followReading = false;
let followScrolling = false; // our own scroll, so it isn't taken for the user's

/** The element that actually scrolls the chat (#chat itself, or a wrapper a theme put around it). */
function chatScroller(from) {
    for (let el = from; el && el !== document.body; el = el.parentElement) {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 4) return el;
    }
    return document.scrollingElement;
}

/**
 * Scroll the chat to the line being read (or at least its message).
 * Measures the highlighted text itself, so it works even where a theme turns the quote into a box-less element.
 */
function jumpToReading() {
    const mesId = playingMessageId ?? readingMessageId;
    const mesEl = mesId !== null ? document.querySelector(`#chat .mes[mesid="${mesId}"]`) : null;
    const box = chatScroller(mesEl ?? document.getElementById('chat'));
    if (!box) return false;
    const viewOf = () => (box === document.scrollingElement ? { top: 0, height: window.innerHeight } : box.getBoundingClientRect());
    // where the line is now: the whole highlighted line (all its pieces), or the message top as a fallback
    const spotRect = () => {
        const spot = readingSpot?.startContainer?.isConnected ? readingSpot : null;
        if (!spot) return null;
        let top = Infinity, bottom = -Infinity;
        try {
            for (const r of readingRanges.length ? readingRanges : [spot]) {
                const b = r.getBoundingClientRect();
                if (!b.width && !b.height) continue;
                top = Math.min(top, b.top);
                bottom = Math.max(bottom, b.bottom);
            }
        } catch { return null; }
        return top < Infinity ? { top, height: bottom - top } : null;
    };
    const targetFor = () => {
        const view = viewOf();
        const r = spotRect();
        if (!r) {
            const m = mesEl?.getBoundingClientRect();
            return m ? box.scrollTop + (m.top - view.top) - 8 : null;
        }
        // a short line sits in the middle; a long one starts a little below the top so all of it can be read
        const lead = r.height < view.height * 0.5 ? (view.height - r.height) / 2 : Math.min(view.height * 0.15, 60);
        return box.scrollTop + (r.top - view.top) - lead;
    };
    const target = targetFor();
    if (target === null) return false;
    followScrolling = true;
    // a long way off → jump at once (a smooth scroll over a long chat crawls and gets cut off); close by → glide
    const far = Math.abs(target - box.scrollTop) > viewOf().height * 1.5;
    box.scrollTo({ top: Math.max(0, target), behavior: far ? 'auto' : 'smooth' });
    // the page may still shift a little (▶ buttons appearing, pictures loading) → check once more and fix it
    clearTimeout(jumpToReading.settle);
    jumpToReading.settle = setTimeout(() => {
        const again = targetFor();
        if (again !== null && Math.abs(again - box.scrollTop) > 24) box.scrollTo({ top: Math.max(0, again), behavior: 'auto' });
        setTimeout(() => { followScrolling = false; }, 150);
    }, far ? 350 : 700);
    return true;
}

function setFollowReading(on) {
    followReading = !!on;
    $('.vc_player .vc_pbtn_follow').toggleClass('vc_on', followReading);
}

function clearHighlight() {
    readingSpot = null;
    readingRanges = [];
    try {
        globalThis.CSS?.highlights?.delete(HL_NAME);
        if (currentHlName !== HL_NAME) globalThis.CSS?.highlights?.delete(currentHlName);
    } catch { /* unsupported */ }
}

/** Highlight name for a character's color; the ::highlight() rule is added once per color. */
function highlightNameFor(line) {
    const color = line ? String(findCastEntry(line.speaker)?.color ?? '') : '';
    const m = /^#([0-9a-f]{6})$/i.exec(color);
    if (!m) return HL_NAME;
    const name = `vc-hl-${m[1].toLowerCase()}`;
    if (!document.getElementById(`vc_style_${name}`)) {
        const r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
        const style = document.createElement('style');
        style.id = `vc_style_${name}`;
        style.textContent = `::highlight(${name}) { background-color: rgba(${r}, ${g}, ${b}, 0.4); }`;
        document.head.appendChild(style);
    }
    return name;
}

/** Letters and digits only, lowercased: immune to quotes/apostrophes (' vs ’), ellipses, markdown and spacing. */
const MATCH_CHAR = /[\p{L}\p{N}]/u;

function textIndex(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let full = '';
    const map = []; // index in `full` -> { node, offset }
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.nodeValue ?? '';
        for (let i = 0; i < t.length; i++) {
            if (!MATCH_CHAR.test(t[i])) continue;
            full += t[i].toLowerCase();
            map.push({ node: n, offset: i });
        }
    }
    return { full, map };
}

function bigrams(str) {
    const m = new Map();
    for (let i = 0; i < str.length - 1; i++) {
        const g = str.slice(i, i + 2);
        m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
}

function dice(a, bTarget, bLen) {
    const ga = bigrams(a);
    let hit = 0;
    for (const [g, n] of ga) hit += Math.min(n, bTarget.get(g) ?? 0);
    return (2 * hit) / Math.max(1, (a.length - 1) + bLen);
}

/** Exact → follow-the-pieces → fuzzy (similar wording). Returns [start, end) in `full` or null. */
function matchSpan(full, target, from) {
    // 1) exact, preferring the part after the previous line
    let idx = full.indexOf(target, from);
    if (idx === -1) idx = full.indexOf(target);
    if (idx !== -1) return [idx, idx + target.length];
    if (target.length <= 8) return null;

    // 2) start matches, then follow the rest piece by piece (narration cut out of the middle, small edits)
    const k = Math.min(12, Math.floor(target.length / 2));
    let start = full.indexOf(target.slice(0, k), from);
    if (start === -1) start = full.indexOf(target.slice(0, k));
    if (start !== -1) {
        let end = start + k;
        let matched = k;
        let i = k;
        while (i < target.length) {
            const chunk = target.slice(i, i + Math.min(5, target.length - i));
            const q = full.indexOf(chunk, end);
            if (q === -1 || q - end > 300) { i++; continue; }
            let len = chunk.length;
            while (i + len < target.length && full[q + len] === target[i + len]) len++;
            end = q + len;
            i += len;
            matched += len;
        }
        if (matched / target.length >= 0.6) return [start, end];
    }

    // 3) fuzzy: the window whose wording is most similar (AI reworded the start, fixed typos, etc.)
    const L = target.length;
    if (full.length < L * 0.6) return null;
    const tg = bigrams(target);
    const tLen = L - 1;
    const step = Math.max(1, Math.floor(L / 8));
    let best = -1;
    let bestAt = -1;
    const score = (at) => {
        const sc = dice(full.slice(at, at + L), tg, tLen);
        // slight preference for text after the previous line
        return at >= from ? sc + 0.02 : sc;
    };
    for (let at = 0; at <= Math.max(0, full.length - Math.floor(L * 0.6)); at += step) {
        const sc = score(at);
        if (sc > best) { best = sc; bestAt = at; }
    }
    if (bestAt === -1) return null;
    for (let at = Math.max(0, bestAt - step); at <= bestAt + step; at++) {
        const sc = score(at);
        if (sc > best) { best = sc; bestAt = at; }
    }
    if (best < 0.62) return null;
    // fine-tune the start, then the end (one edge at a time keeps it fast)
    let bs = bestAt;
    let be = Math.min(full.length, bestAt + L);
    const pad = Math.min(step + 3, 20);
    for (let st = Math.max(0, bestAt - pad); st <= Math.min(be - 2, bestAt + pad); st++) {
        const sc = dice(full.slice(st, be), tg, tLen);
        if (sc > best) { best = sc; bs = st; }
    }
    for (let en = Math.max(bs + 2, be - pad); en <= Math.min(full.length, be + pad); en++) {
        const sc = dice(full.slice(bs, en), tg, tLen);
        if (sc > best) { best = sc; be = en; }
    }
    return [bs, be, true];
}

/** Grow a fuzzy match to whole words (only where words are separated by spaces). */
function snapToWords(map, start, end) {
    const isWordChar = ch => ch && MATCH_CHAR.test(ch);
    const a = map[start];
    while (a.offset > 0 && isWordChar(a.node.nodeValue[a.offset - 1])) a.offset--;
    const b = map[end - 1];
    while (b.offset + 1 < b.node.nodeValue.length && isWordChar(b.node.nodeValue[b.offset + 1])) b.offset++;
    return [a, b];
}

/**
 * @param {number} [from] index (in letters/digits) where the previous line ended — keeps repeated/short lines in order
 * @returns {Range|null} range with `vcEnd` (letters/digits index after the match)
 */
const spanCache = new WeakMap(); // message element → Map(key → span) — the same lookups repeat a lot

function findTextRange(root, needle, from = 0) {
    if (!root) return null;
    const { full, map } = textIndex(root);
    const target = [...String(needle ?? '')].filter(ch => MATCH_CHAR.test(ch)).join('').toLowerCase();
    if (!target || !full) return null;
    let cache = spanCache.get(root);
    if (!cache) { cache = new Map(); spanCache.set(root, cache); }
    const key = `${full.length}|${hashString(full)}|${Math.min(from, full.length)}|${target}`;
    let span = cache.get(key);
    if (span === undefined) {
        span = matchSpan(full, target, Math.min(from, full.length));
        if (cache.size > 500) cache.clear();
        cache.set(key, span);
    }
    if (!span) return null;
    const [start, end, fuzzy] = span;
    let a = map[start];
    let b = map[end - 1];
    if (fuzzy) [a, b] = snapToWords(map, start, end).map(x => ({ ...x }));
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset + 1);
    range.vcStart = start;
    range.vcEnd = end;
    return range;
}

// --- Original <-> translation mapping, so the highlight follows whichever one is on screen ---

const SEGMENT_RE = /"[^"\n]+"|\u201C[^\u201D\n]+\u201D|\u300C[^\u300D\n]+\u300D|\u300E[^\u300F\n]+\u300F|\*[^*\n]+\*/g;

/** Comparable form: no markdown/quote marks, collapsed spaces, lowercase. */
function normForMatch(str) {
    return String(str ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_~`"\u201C\u201D\u300C\u300D\u300E\u300F]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

function textLines(str) {
    return cleanMessageText(str).split('\n').map(l => l.trim()).filter(Boolean);
}

/** Every version of this message's text we know about (original first). */
function messageVersions(message) {
    const ex = message?.extra ?? {};
    const list = [message?.mes, ex.mirror_translator?.display, ex.display_text, ex.original_translation_backup];
    const seen = new Set();
    return list.filter(t => {
        if (!t || typeof t !== 'string') return false;
        const key = normForMatch(t);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

/** Comparable spoken letters, ignoring punctuation and spacing between joined dialogue pieces. */
function spokenKey(text) {
    return [...normForMatch(text)].filter(ch => MATCH_CHAR.test(ch)).join('');
}

/** Where the spoken line sits; segIndices covers dialogue joined across intervening narration. */
function locateLine(text, needle) {
    const target = normForMatch(needle);
    if (!target) return null;
    const probe = target.length > 16 ? target.slice(0, 16) : target;
    const lines = textLines(text);
    const spoken = spokenKey(needle);
    // Try complete groups before the old prefix/fuzzy fallback. A TTS line can contain
    // two or more quoted pieces while omitting the narration between them.
    if (spoken) for (let li = 0; li < lines.length; li++) {
        const segs = lines[li].match(SEGMENT_RE) ?? [];
        const keys = segs.map(spokenKey);
        for (let start = 0; start < keys.length; start++) {
            let joined = '';
            const indices = [];
            for (let end = start; end < keys.length; end++) {
                if (!keys[end]) continue;
                const candidate = joined + keys[end];
                if (!spoken.startsWith(candidate)) {
                    // Italic narration between quotes is not necessarily a spoken thought.
                    if (indices.length && segs[end].startsWith('*')) continue;
                    break;
                }
                joined = candidate;
                indices.push(end);
                if (indices.length > 1 && joined === spoken) {
                    return { lineIdx: li, segIdx: start, segIndices: indices };
                }
            }
        }
    }
    for (let li = 0; li < lines.length; li++) {
        const nl = normForMatch(lines[li]);
        if (!nl.includes(target) && !nl.includes(probe)) continue;
        const segs = lines[li].match(SEGMENT_RE) ?? [];
        const segIdx = segs.findIndex(sg => {
            const ns = normForMatch(sg);
            return ns && (ns.includes(probe) || target.includes(ns));
        });
        return { lineIdx: li, segIdx };
    }
    return null;
}

/** The matching piece of another version of the text (same line, same segment if possible). */
function pieceAt(text, pos) {
    const line = textLines(text)[pos.lineIdx];
    if (!line) return null;
    const segs = line.match(SEGMENT_RE) ?? [];
    const piece = pos.segIdx >= 0 && segs[pos.segIdx] ? segs[pos.segIdx] : line;
    return piece.replace(/^[*"\u201C\u300C\u300E]+|[*"\u201D\u300D\u300F]+$/g, '').replace(/[*_~`]/g, '').trim();
}

/** Match every piece of a joined spoken line, never paint the narration in between. */
function findPieceRanges(root, text, pos, from = 0) {
    if (!pos?.segIndices?.length) {
        const piece = pieceAt(text, pos);
        const range = piece && findTextRange(root, piece, from);
        return range ? [range] : [];
    }
    const line = textLines(text)[pos.lineIdx];
    const segments = line?.match(SEGMENT_RE) ?? [];
    if (pos.segIndices.some(index => !segments[index])) return [];
    const { full, map } = textIndex(root);
    const keys = pos.segIndices.map(index => spokenKey(segments[index]));
    if (keys.some(key => !key)) return [];
    const maxGap = spokenKey(line).length;
    // Retry a later first piece if an earlier repeated quote cannot complete the group.
    function search(startAt, stopBefore = Infinity) {
        let first = full.indexOf(keys[0], startAt);
        while (first !== -1 && first < stopBefore) {
            const spans = [];
            let cursor = first;
            for (const key of keys) {
                const start = full.indexOf(key, cursor);
                if (start === -1 || start - cursor > maxGap) break;
                spans.push([start, start + key.length]);
                cursor = start + key.length;
            }
            if (spans.length === keys.length) return spans;
            first = full.indexOf(keys[0], first + 1);
        }
        return null;
    }
    const spans = search(from) ?? (from > 0 ? search(0, from) : null);
    if (!spans) return [];
    const ranges = spans.map(([start, end]) => {
        const range = document.createRange();
        range.setStart(map[start].node, map[start].offset);
        range.setEnd(map[end - 1].node, map[end - 1].offset + 1);
        range.vcStart = start;
        range.vcEnd = end;
        return range;
    });
    // Existing cursor consumers read the first range: advance past the entire spoken group.
    ranges[0].vcEnd = spans[spans.length - 1][1];
    return ranges;
}

/** Side-by-side translation on screen: highlight the line in both languages. */
function findBilingualRanges(root, message, text) {
    const pairs = bilingualParts(message?.extra?.display_text);
    if (!pairs) return [];
    // SillyTavern prefixes classes inside messages with "custom-"
    const els = {
        orig: root.querySelectorAll('.original_text, .custom-original_text'),
        trans: root.querySelectorAll('.translated_text, .custom-translated_text'),
    };
    if (els.orig.length !== pairs.orig.length || els.trans.length !== pairs.trans.length) return [];
    const ranges = [];
    for (const [from, to] of [['orig', 'trans'], ['trans', 'orig']]) {
        for (let p = 0; p < pairs[from].length; p++) {
            const pos = locateLine(pairs[from][p], text);
            if (!pos) continue;
            if (pos.segIndices) {
                ranges.push(...findPieceRanges(els[from][p], pairs[from][p], pos));
                ranges.push(...findPieceRanges(els[to][p], pairs[to][p], { ...pos, lineIdx: 0 }));
            } else {
                const own = findTextRange(els[from][p], text) ?? findTextRange(els[from][p], pieceAt(pairs[from][p], pos));
                const piece = pieceAt(pairs[to][p], { lineIdx: 0, segIdx: pos.segIdx });
                const other = piece && findTextRange(els[to][p], piece);
                if (own) ranges.push(own);
                if (other) ranges.push(other);
            }
            if (ranges.length) return ranges;
        }
    }
    return ranges;
}

function findLineRanges(root, messageId, text, from = 0) {
    const message = SillyTavern.getContext().chat?.[messageId];
    const both = findBilingualRanges(root, message, text);
    if (both.length) {
        both.forEach(r => { delete r.vcEnd; delete r.vcStart; }); // per-paragraph positions, not usable as a message-wide cursor
        return both;
    }
    // Resolve complete dialogue groups before a fuzzy match can settle on just the first quote.
    const versions = messageVersions(message);
    for (const source of versions) {
        const pos = locateLine(source, text);
        if (!pos?.segIndices) continue;
        const own = findPieceRanges(root, source, pos, from);
        if (own.length) return own;
        for (const other of versions) {
            if (other === source) continue;
            const translated = findPieceRanges(root, other, pos, from);
            if (translated.length) return translated;
        }
    }
    const single = findLineRange(root, message, text, from);
    return single ? [single] : [];
}

/** Where (letters/digits index) the script's line #index should start searching: right after line #index-1. */
function cursorBefore(root, messageId, script, index) {
    let cursor = 0;
    for (let i = 0; i < index; i++) {
        const l = script[i];
        if (!l) continue;
        const r = findLineRanges(root, messageId, l.orig ?? l.text, cursor)[0];
        if (r?.vcEnd) cursor = r.vcEnd;
    }
    return cursor;
}

function findLineRange(root, message, text, from = 0) {
    const direct = findTextRange(root, text, from);
    if (direct) return direct;
    // not on screen as-is → the other language is showing; map through the line position
    if (!message) return null;
    const versions = messageVersions(message);
    for (const src of versions) {
        const pos = locateLine(src, text);
        if (!pos) continue;
        for (const other of versions) {
            if (other === src) continue;
            const piece = pieceAt(other, pos);
            const range = piece && findTextRange(root, piece);
            if (range) return range;
        }
    }
    return null;
}

/** @returns {number|null} where this line ended (pass as `from` for the next line) */
function highlightLine(messageId, text, line = null, from = 0) {
    clearHighlight();
    if (messageId === null || !getSettings().highlight) return null;
    if (!globalThis.CSS?.highlights || typeof globalThis.Highlight === 'undefined') return null;
    const root = document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`);
    if (!root) return null;
    try {
        const ranges = findLineRanges(root, messageId, text, from);
        if (ranges.length) {
            currentHlName = highlightNameFor(line);
            CSS.highlights.set(currentHlName, new Highlight(...ranges));
            readingSpot = ranges[0];
            readingRanges = ranges;
            readingMessageId = messageId;
            if (followReading) setTimeout(() => jumpToReading(), 0);
            return ranges[0].vcEnd ?? null;
        }
    } catch (e) {
        console.debug(LOG, 'highlight failed', e);
    }
    return null;
}

// --- 특정 캐릭터만 듣기 (per bot) ---

function listenState(create = false) {
    const bot = currentBot();
    if (!bot) return null;
    const s = getSettings();
    s.listenOnly ??= {};
    if (!s.listenOnly[bot.key] && create) s.listenOnly[bot.key] = { on: false, keys: [], known: [], others: true };
    return s.listenOnly[bot.key] ?? null;
}

/** One key per character: '__user__' for the user's character, the cast row's first name, or the speaker name. */
function speakerKey(speaker) {
    const n = normName(speaker);
    if (!n) return '';
    if (userCharacterNames().has(n)) return '__user__';
    const entry = findCastEntry(speaker);
    if (entry) {
        const first = String(entry.names ?? '').split(',')[0]?.trim();
        if (first && first.toLowerCase() !== '{{user}}') return normName(first);
    }
    return n;
}

/** Everyone who could be picked: me, this bot's cast, the shared cast, and speakers found in this chat. */
function listenCandidates() {
    const ctx = SillyTavern.getContext();
    const out = new Map(); // key → label
    const extras = new Set(); // keys found only in this chat (not in a cast) — these can be taken off the list
    out.set('__user__', `나 (${userNameFor((ctx.chat?.length ?? 1) - 1) || '내 캐릭터'})`);
    for (const e of allCastEntries()) {
        const first = String(e.names ?? '').split(',')[0]?.trim();
        if (!first || first.toLowerCase() === '{{user}}') continue;
        const k = speakerKey(first);
        if (k && !out.has(k)) out.set(k, first);
    }
    for (const m of ctx.chat ?? []) {
        const variants = m?.extra?.[MODULE_NAME]?.variants ?? {};
        for (const entry of Object.values(variants)) {
            for (const line of entry?.script ?? []) {
                if (!line?.speaker || line.type === 'sfx') continue;
                const k = speakerKey(line.speaker);
                if (k && !out.has(k)) { out.set(k, line.speaker); extras.add(k); }
            }
        }
    }
    out.extras = extras;
    return out;
}

/** Should this line be voiced under 특정 캐릭터만 듣기? */
function listenAllows(line) {
    if (line?.type === 'sfx') return true;
    const st = listenState();
    if (!st?.on) return true;
    const k = speakerKey(line?.speaker);
    if (st.dropped?.includes(k)) return !!st.others; // taken off the list → counts as a side character
    if (st.keys.includes(k)) return true;
    if (st.known.includes(k)) return false;
    return !!st.others; // someone new (side characters etc.)
}

function renderListenList() {
    const $box = $('#voice_cast_listen_list');
    if (!$box.length) return;
    const st = listenState();
    $('#voice_cast_listen_on').prop('checked', !!st?.on);
    if (!currentBot()) {
        $('#voice_cast_listen_on').prop('disabled', true);
        $box.hide();
        return;
    }
    $('#voice_cast_listen_on').prop('disabled', false);
    if (!st?.on) { $box.hide().empty(); return; }
    const cands = listenCandidates();
    st.dropped ??= [];
    // anyone newly found since last time starts checked
    for (const k of cands.keys()) {
        if (st.dropped.includes(k)) continue;
        if (!st.known.includes(k)) { st.known.push(k); st.keys.push(k); }
    }
    const drop = (keys) => {
        for (const k of keys) {
            if (!st.dropped.includes(k)) st.dropped.push(k);
            st.keys = st.keys.filter(x => x !== k);
            st.known = st.known.filter(x => x !== k);
        }
        save();
        renderListenList();
        refreshLineButtons({ rebuild: true });
    };
    $box.empty().show();
    const shownExtras = [];
    for (const [k, label] of cands) {
        if (st.dropped.includes(k)) continue;
        const extra = cands.extras.has(k);
        if (extra) shownExtras.push(k);
        const $l = $(`<label class="vc_check vc_listen_item"><input type="checkbox" /><span></span></label>`);
        $l.find('span').text(label);
        $l.find('input').prop('checked', st.keys.includes(k)).on('change', function () {
            st.keys = st.keys.filter(x => x !== k);
            if (this.checked) st.keys.push(k);
            save();
            refreshLineButtons({ rebuild: true });
        });
        // someone found only in this chat (no cast row) can be taken off the list → then 모브·단역 below decides
        if (extra) {
            $('<i class="fa-solid fa-xmark vc_listen_drop" title="목록에서 빼기 (아래 \'그 외 모브·단역\'으로 묶여요)"></i>')
                .on('click', (e) => { e.preventDefault(); e.stopPropagation(); drop([k]); })
                .appendTo($l);
        }
        $box.append($l);
    }
    if (shownExtras.length >= 2) {
        $(`<a href="#" class="vc_listen_drop_all">캐스트에 없는 사람 ${shownExtras.length}명 목록에서 모두 빼기</a>`)
            .on('click', (e) => { e.preventDefault(); drop(shownExtras); })
            .appendTo($box);
    }
    if (st.dropped.length) {
        $(`<a href="#" class="vc_listen_restore">뺀 사람 ${st.dropped.length}명 다시 보이기</a>`)
            .on('click', (e) => { e.preventDefault(); st.dropped = []; save(); renderListenList(); refreshLineButtons({ rebuild: true }); })
            .appendTo($box);
    }
    const $o = $(`<label class="vc_check vc_listen_others"><input type="checkbox" /><span>그 외 새로 나오는 사람 (모브·단역)</span></label>`);
    $o.find('input').prop('checked', !!st.others).on('change', function () {
        st.others = this.checked;
        save();
        refreshLineButtons({ rebuild: true });
    });
    $box.append($o);
}

let paused = false;
let nowPlaying = null; // { messageId, line, index, total } — what the bottom player shows

function setNowPlaying(info) {
    nowPlaying = info;
    updatePlayer();
}

async function waitWhilePaused(mySession, generationToken = generationEpoch) {
    while (paused && mySession === session && generationToken === generationEpoch) await sleep(200);
}

/** ⏯ — pause/resume; when nothing is playing, plays the last message. */
/**
 * ⏯ going on after the line heard last: the rest of that message, to its end (whatever 이어 듣기 says —
 * that only decides whether to carry on into the next message). After its last line, the message starts over.
 * Which lines count follows the 이어 듣기 choice: only voices already made, or make the missing ones too.
 */
function resumeFromLast(onlyIn = null) {
    if (!lastLine || (onlyIn !== null && lastLine.messageId !== onlyIn)) return false;
    // '이미 만든 음성만' (the default) never makes new audio here — no surprise credits; '전부' makes what's missing
    const make = getSettings().continueMode === 'all';
    const next = findStepTarget(lastLine, 1, make);
    if (next && next.messageId === lastLine.messageId) playMessage(next.messageId, { fromLine: next.index, savedOnly: !make });
    else playMessage(lastLine.messageId, { savedOnly: !make });
    return true;
}

/** The voiceable message taking up the biggest part of the chat view right now, or null. */
function mostVisibleMessageId() {
    const box = document.getElementById('chat')?.getBoundingClientRect();
    if (!box || box.height <= 0) return null;
    const chat = SillyTavern.getContext().chat ?? [];
    let best = null;
    let bestPx = 0;
    for (const el of document.querySelectorAll('#chat .mes[mesid]')) {
        const r = el.getBoundingClientRect();
        const px = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
        if (px <= bestPx) continue;
        const id = Number(el.getAttribute('mesid'));
        if (Number.isNaN(id) || !isVoiceableMessage(chat[id])) continue;
        best = id;
        bestPx = px;
    }
    return best;
}

function togglePause() {
    const busy = playingMessageId !== null || linePlay || clipPlayKey;
    if (!busy) {
        // ⏯ while idle, with "보이는 메시지부터" on: the message filling most of the screen. Heard there before → go on from that line;
        // otherwise play it from the start (made now if it has no voices yet, the saved ones if it has).
        const seen = getSettings().playerSeen ? mostVisibleMessageId() : null;
        if (seen !== null) {
            if (resumeFromLast(seen)) return;
            // 📖 읽다가: a message not split into lines yet is only split (▶ per line); ⏯ again then reads it
            if (readMode() !== 'off' && !hasScriptFor(SillyTavern.getContext().chat?.[seen])) {
                prepareMessage(seen);
                return;
            }
            playMessage(seen);
            return;
        }
        if (resumeFromLast()) return;
        const chat = SillyTavern.getContext().chat ?? [];
        for (let j = chat.length - 1; j >= 0; j--) {
            if (chat[j] && isVoiceableMessage(chat[j]) && !chat[j].is_user) { playMessage(j); return; }
        }
        return;
    }
    paused = !paused;
    if (paused) currentAudio?.pause();
    else currentAudio?.play().catch(() => {});
    for (const a of bedAudios) { if (paused) a.pause(); else a.play().catch(() => {}); }
    updatePlayer();
}

// 효과음 겹쳐 재생: sounds that play under the voices (not waited for)
const overlayAudios = new Set();
/** "fast" / "slow" on a sound: quicker or slower, pitch moving with it like a real recording played at another speed. */
function setSfxPace(audio, rate) {
    const r = Number(rate);
    if (!(r > 0) || r === 1) return;
    try { audio.preservesPitch = false; audio.playbackRate = Math.min(1.6, Math.max(0.6, r)); } catch { /* ignore */ }
}
function playOverlay(url, line, fx = null) {
    const audio = new Audio(url);
    const mySession = session;
    audio.ontimeupdate = () => { if (mySession !== session) { audio.pause(); overlayAudios.delete(audio); } };
    const master = Number(getSettings().volume);
    audio.volume = Math.min(1, Math.max(0, (Number.isNaN(master) ? 1 : master) * castVolumeFor(line) * 0.85 * (fx?.gain ?? 1)));
    setSfxPace(audio, fx?.rate);
    overlayAudios.add(audio);
    const done = () => overlayAudios.delete(audio);
    // "x3": the same short sound again, a beat apart
    let left = Math.max(1, fx?.count ?? 1) - 1;
    audio.onended = () => {
        if (left-- > 0 && overlayAudios.has(audio)) {
            setTimeout(() => { if (overlayAudios.has(audio)) { audio.currentTime = 0; audio.play().catch(done); } }, 110);
        } else done();
    };
    audio.onerror = done;
    audio.play().catch(done);
}

// 🔁 반복: a sound of mine marked 🔁 (or a tag with "4s" / "ongoing") loops quietly (30%) under the voices.
// It ends at a "[stop]" line, after its seconds, or when the message ends; an "ongoing" one carries into the next message.
const bedAudios = new Set();
let bedBoost = 1;        // > 1 between lines: the background comes up a little while nobody speaks
let ambientMsg = null;   // message that left an "ongoing" sound playing
let ambientTimer = null; // …which fades out by itself if the next message is not played soon
const AMBIENT_GRACE_MS = 20000;
function isLoopSfxKey(key) {
    if (!key || !isLocalSfxKey(key)) return false;
    const id = customSfxIdFromKey(key);
    return !!id && (getSettings().customSfx ?? []).some(c => String(c.id) === String(id) && c.loop);
}
function fadeAudio(audio, to, ms, then) {
    const from = audio.volume;
    const t0 = performance.now();
    clearInterval(audio._vcFade);
    audio._vcFade = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        audio.volume = Math.min(1, Math.max(0, from + (to - from) * k));
        if (k >= 1) { clearInterval(audio._vcFade); then?.(); }
    }, 40);
}
// up to 3 loops play together (kiss + bed creak …); the more there are, the softer each one gets
const BED_MAX = 3;
const BED_GAP_BOOST = 1.5;
const BED_GAIN = [1, 0.8, 0.65];
function activeBeds() {
    return [...bedAudios].filter(a => !a._vcStopping);
}
function balanceBeds(ms = 400) {
    const live = activeBeds();
    const g = BED_GAIN[Math.min(live.length, BED_GAIN.length) - 1] ?? 0.65;
    for (const a of live) fadeAudio(a, Math.min(1, a._vcBase * g * bedBoost), ms);
}
function setBedBoost(boost, ms = 300) {
    if (bedBoost === boost) return;
    bedBoost = boost;
    if (bedAudios.size) balanceBeds(ms);
}
function playBed(url, line, fx = null) {
    const key = line?.audioKey || url;
    // the same loop again → it is already playing, keep it going
    const same = activeBeds().find(a => sameSfxTake(a._vcKey, key));
    if (same) {
        if (fx?.ongoing) same._vcOngoing = true;
        // "[bed creak, fast]" while it is already going: only the pace changes
        if (fx && fx.rate !== 1) setSfxPace(same, fx.rate);
        return;
    }
    const master = Number(getSettings().volume);
    const audio = new Audio(url);
    const music = isMusicKey(key);
    audio._vcKey = key;
    audio._vcMusic = music;
    audio._vcBase = Math.min(1, Math.max(0, (Number.isNaN(master) ? 1 : master) * castVolumeFor(line) * bedLevel(key) * (fx?.gain ?? 1)));
    audio._vcName = fx?.name ?? '';
    setSfxPace(audio, fx?.rate);
    // music always carries into the next message; a new piece takes over from the one before
    audio._vcOngoing = !!fx?.ongoing || music;
    if (music) for (const other of activeBeds()) if (other._vcMusic) stopBed(other, 1800);
    // "4s": this one ends by itself
    if (fx?.seconds > 0 && !fx.ongoing && !music) audio._vcTimer = setTimeout(() => { if (bedAudios.has(audio) && !audio._vcStopping) stopBed(audio, 700); }, fx.seconds * 1000);
    audio.volume = 0;
    const done = () => { clearInterval(audio._vcFade); bedAudios.delete(audio); };
    audio.onerror = done;
    audio.loop = true;
    // too many loops → the oldest one fades out
    const live = activeBeds();
    if (live.length >= BED_MAX) stopBed(live[0], 800);
    bedAudios.add(audio);
    audio.play().then(() => balanceBeds()).catch(done);
}
function stopBed(audio, ms) {
    audio._vcStopping = true;
    clearTimeout(audio._vcTimer);
    fadeAudio(audio, 0, ms, () => { audio.pause(); bedAudios.delete(audio); });
    balanceBeds(ms);
}
function stopAllBeds(ms = 0, { keepAmbient = false } = {}) {
    for (const a of [...bedAudios]) {
        if (keepAmbient && a._vcOngoing && !a._vcStopping) continue;
        if (ms > 0 && !a.paused) stopBed(a, ms);
        else { clearInterval(a._vcFade); clearTimeout(a._vcTimer); a.pause(); bedAudios.delete(a); }
    }
    if (!keepAmbient) { clearTimeout(ambientTimer); ambientTimer = null; ambientMsg = null; }
}
/** Two sound keys that are takes of one sound (same words): a loop that is going on is not started again as another take. */
function sameSfxTake(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (!isLocalSfxKey(a) || !isLocalSfxKey(b)) return false;
    const x = a.slice(SFX_KEY_PREFIX.length);
    const y = b.slice(SFX_KEY_PREFIX.length);
    return [customSfxLibrary(), SFX_LIBRARY].some(lib => lib.some(e => e.files.includes(x) && e.files.includes(y)));
}

/** A "[stop]" line: every repeating sound fades out; "[stop: rain]" only the one that tag would play. */
function stopBedsNamed(name, ms = 1200) {
    const live = activeBeds();
    if (!name) { for (const a of live) if (!a._vcMusic) stopBed(a, ms); return; } // a plain [stop] leaves the music
    // "[stop: music]": no piece fits this scene → the one from before fades out
    if (/^(?:the\s+)?(?:background\s+)?(?:music|bgm)$/i.test(String(name).trim())) { for (const a of live) if (a._vcMusic) stopBed(a, 1800); return; }
    const local = localSfxFor({ type: 'sfx', text: name });
    const wanted = new Set(sfxWords(name));
    for (const a of live) {
        const sameFile = local && sameSfxTake(a._vcKey, SFX_KEY_PREFIX + local);
        const sameName = sfxWords(a._vcName).some(w => wanted.has(w));
        if (sameFile || sameName) stopBed(a, ms);
    }
}
/** The message is over: repeating sounds fade; an "ongoing" one stays for the next message, but not for long. */
function endMessageBeds(messageId) {
    setBedBoost(1, 0);
    stopAllBeds(1800, { keepAmbient: true });
    clearTimeout(ambientTimer);
    ambientTimer = null;
    if (!activeBeds().length || messageId === null) { stopAllBeds(1800); return; }
    ambientMsg = messageId;
    ambientTimer = setTimeout(() => stopAllBeds(2500), AMBIENT_GRACE_MS);
}

function stopPlayback(opts = null) {
    const wasPlaying = apiActive;
    for (const a of overlayAudios) a.pause();
    overlayAudios.clear();
    // only playMessage() asks to keep a background sound going (its argument is never an event object)
    const keepAmbient = opts?.keepAmbient === true;
    bedBoost = 1;
    stopAllBeds(300, { keepAmbient });
    session++;
    paused = false;
    setNowPlaying(null);
    clearHighlight();
    setLinePlaying(null);
    setClipPlaying(null);
    if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
    }
    silenceLineAudios();
    if (playingMessageId !== null) {
        setButtonState(playingMessageId, false);
        setStatus(playingMessageId, null);
        playingMessageId = null;
    }
    if (wasPlaying) apiSetIdle('stopped');
}

/** Per-character volume from the cast row (1 = 100%, up to 2 = 200%). */
function castVolumeFor(line) {
    const v = line ? findCastEntry(line.speaker)?.volume : null;
    const own = v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? 1 : Math.max(0, Number(v));
    return own * normFactor(line);
}

// --- 목소리 크기 자동 맞춤 ---------------------------------------------------
// Each new voice clip is measured once (speech parts only). A voice's level is the average of its clips,
// so a whisper stays quieter than a shout — only the difference BETWEEN voices is evened out.
// Nothing is made louder than it was recorded: louder voices come down; when a voice is much quieter than
// the rest, everything else (other voices, sounds) comes down a little (at most 3 dB) to meet it.
const LOUD_MAX_CLIPS = 30;
const LOUD_KEEP_DAYS = 45;
const LOUD_MAX_VOICES = 200;
const LOUD_MAX_CUT_DB = 10;
const LOUD_MAX_LIFT_DB = 3;
let normCache = null; // { shift, gains: Map<voiceId, dB> } — rebuilt after every new measurement

const today = () => Math.floor(Date.now() / 86400000);

/** Loudness of the speech in a clip, in dB (0 = full scale). Silence and pauses are left out. null when there is too little to judge. */
function clipLoudness(buf) {
    const n = buf.length;
    if (!n) return null;
    const chans = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
    const frame = Math.max(1, Math.round(buf.sampleRate * 0.05));
    const powers = [];
    for (let i = 0; i + frame <= n; i += frame) {
        let sum = 0;
        for (let j = i; j < i + frame; j++) {
            let x = 0;
            for (const ch of chans) x += ch[j];
            x /= chans.length;
            sum += x * x;
        }
        powers.push(sum / frame);
    }
    const loud = powers.filter(p => p > 1e-5); // above -50 dB
    if (loud.length < 6) return null;          // under 0.3 s of sound
    const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
    const gate = mean(loud) * 0.1;             // 10 dB under the average: breaths and tails do not count
    const kept = loud.filter(p => p >= gate);
    return 10 * Math.log10(mean(kept));
}

/** A new voice clip was made: measure it and add it to that voice's average. Never throws. */
async function noteLoudness(voiceId, blob) {
    try {
        if (!voiceId || !blob) return;
        const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
        if (!OAC) return;
        const buf = await new OAC(1, 1, 44100).decodeAudioData(await blob.arrayBuffer());
        const db = clipLoudness(buf);
        if (db === null || !Number.isFinite(db)) return;
        const s = getSettings();
        if (!s.loudStats || typeof s.loudStats !== 'object' || Array.isArray(s.loudStats)) s.loudStats = {};
        const [count = 0, avg = db] = Array.isArray(s.loudStats[voiceId]) ? s.loudStats[voiceId] : [];
        const k = Math.min(LOUD_MAX_CLIPS, Number(count) + 1);
        s.loudStats[voiceId] = [k, Math.round((Number(avg) + (db - Number(avg)) / k) * 100) / 100, today()];
        // forget voices nobody has used for a long time
        const ids = Object.keys(s.loudStats);
        if (ids.length > LOUD_MAX_VOICES) {
            ids.sort((a, b) => (s.loudStats[a][2] ?? 0) - (s.loudStats[b][2] ?? 0));
            for (const id of ids.slice(0, ids.length - LOUD_MAX_VOICES)) delete s.loudStats[id];
        }
        normCache = null;
        SillyTavern.getContext().saveSettingsDebounced();
    } catch (e) {
        console.debug(LOG, 'loudness not measured', e);
    }
}

/** How far each known voice is turned down (dB, 0 or below), and `shift`: how far everything else is. */
function normPlan() {
    if (normCache) return normCache;
    const stats = getSettings().loudStats ?? {};
    const now = today();
    const known = Object.entries(stats)
        .filter(([, v]) => Array.isArray(v) && Number(v[0]) >= 1 && Number.isFinite(Number(v[1])) && now - Number(v[2] ?? now) <= LOUD_KEEP_DAYS)
        .map(([id, v]) => ({ id, n: Number(v[0]), db: Number(v[1]) }));
    const plan = { shift: 0, gains: new Map() };
    if (known.length >= 2) {
        const sorted = known.map(k => k.db).sort((a, b) => a - b);
        const mid = sorted.length >> 1;
        const ref = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        // a voice heard only once or twice is trusted less
        const want = known.map(k => ({ id: k.id, d: Math.max(-LOUD_MAX_CUT_DB, (ref - k.db) * Math.min(1, k.n / 3)) }));
        plan.shift = Math.min(LOUD_MAX_LIFT_DB, Math.max(0, ...want.map(w => w.d)));
        for (const w of want) plan.gains.set(w.id, Math.min(0, w.d - plan.shift));
    }
    return (normCache = plan);
}

/** Volume factor (1 or less) from 목소리 크기 자동 맞춤 for this line. */
function normFactor(line) {
    if (!getSettings().normalize) return 1;
    const plan = normPlan();
    if (!plan.gains.size) return 1;
    let db = -plan.shift; // sounds, and voices not measured yet
    if (line && line.type !== 'sfx') {
        const id = line.voiceId || pickVoice(line);
        if (plan.gains.has(id)) db = plan.gains.get(id);
    }
    return Math.pow(10, db / 20);
}

let audioCtx = null;
/** Above 100% the <audio> element can't go louder by itself → route it through a Web Audio gain node. */
function boostAudio(audio, gain) {
    try {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return;
        audioCtx ??= new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        const node = audioCtx.createGain();
        node.gain.value = gain;
        audioCtx.createMediaElementSource(audio).connect(node).connect(audioCtx.destination);
    } catch (e) {
        console.warn(LOG, 'volume boost failed', e);
    }
}

let finishCurrentLine = null; // resolves the line that's playing now (used by ⏮ ⏭)
const playCtl = { jump: null };  // ⏮ = -1, ⏭ = +1 while a message is playing

/** ⏮ / ⏭ from the status pill: jump to the previous/next line of the message that's playing. */
function skipLine(delta) {
    if (playingMessageId === null || !finishCurrentLine) {
        stepLine(delta);
        return;
    }
    playCtl.jump = delta;
    paused = false;
    currentAudio?.pause();
    finishCurrentLine();
}

// Every line clip that is playing. Only one may be heard at a time, and ⏹ silences all of them —
// even one left over from a playback that was replaced while its voice was still being made.
const lineAudios = new Set();
function silenceLineAudios(except = null) {
    for (const a of lineAudios) {
        if (a === except) continue;
        try { a.pause(); } catch { /* ignore */ }
        lineAudios.delete(a);
    }
}

function playUrl(url, mySession, line = null, gainMul = 1, sfxRate = 1) {
    return new Promise((resolve) => {
        if (mySession !== session) return resolve();
        finishCurrentLine = resolve;
        const audio = new Audio(url);
        silenceLineAudios(); // never two lines at once
        lineAudios.add(audio);
        const end = () => { lineAudios.delete(audio); resolve(); };
        // its playback was stopped or replaced → this clip goes quiet too
        audio.ontimeupdate = () => { if (mySession !== session) { audio.pause(); end(); } };
        const master = Number(getSettings().volume);
        const vol = (Number.isNaN(master) ? 1 : Math.max(0, master)) * castVolumeFor(line) * (Number(gainMul) > 0 ? Number(gainMul) : 1);
        audio.volume = Math.min(1, vol);
        const own = Number(line ? findCastEntry(line.speaker)?.rate : NaN);
        const rate = (Number(getSettings().rate) || 1) * (own > 0 ? own : 1);
        audio.playbackRate = Math.min(2, Math.max(0.5, rate));
        audio.preservesPitch = true;
        setSfxPace(audio, sfxRate);
        if (vol > 1) boostAudio(audio, vol);
        currentAudio = audio;
        audio.onended = end;
        audio.onerror = () => { console.warn(LOG, 'audio error'); end(); };
        audio.play().catch((e) => { console.warn(LOG, 'play blocked:', e); end(); });
    });
}

/**
 * Starts synthesis for all lines with limited concurrency; returns one promise per line.
 * @param {(ready: number) => void} [onProgress] called whenever another line is ready
 */
function synthesizeAll(lines, isActive, onProgress = null) {
    if (typeof isActive === 'number') {
        const mySession = isActive;
        isActive = () => mySession === session;
    }
    const token = generationEpoch;
    const wasActive = isActive;
    isActive = () => token === generationEpoch && wasActive();
    const limit = Math.max(1, Number(getSettings().concurrency) || 2);
    const results = lines.map(() => {
        let resolve;
        const p = new Promise(r => { resolve = r; });
        return { p, resolve };
    });
    let next = 0;
    let ready = 0;
    let firstError = true;
    let pinnedChanged = false;
    let running = 0;
    let doneResolve;
    const done = new Promise(r => { doneResolve = r; });
    const cancel = () => { for (const r of results) r.resolve(null); };
    generationQueues.add(cancel);
    done.then(() => generationQueues.delete(cancel));
    const finish = (i, url) => {
        results[i].resolve(url);
        ready++;
        try { onProgress?.(ready); } catch { /* ignore */ }
    };

    async function worker() {
        while (next < lines.length && isActive()) {
            const i = next++;
            const { text, voiceId, src } = lines[i];
            if (voiceId === SFX_STOP_VOICE) { finish(i, ''); continue; }
            try {
                // 1) audio already pinned to this script line → replay it exactly, whatever the settings are now
                if (src?.audioKey && !src._fresh) {
                    if (isBlockedAdultKey(src.audioKey)) { finish(i, null); continue; }
                    const pinned = await getCachedAudio(src.audioKey);
                    if (pinned) {
                        finish(i, pinned);
                        continue;
                    }
                }
                const fresh = !!src?._fresh;
                if (src) delete src._fresh;
                if (!isActive()) break;
                const { url, key } = await synthesize(text, voiceId, { fresh, ...voiceSettingsFor(src), localSfx: localSfxFor(src), generationToken: token, generationActive: isActive, measure: src?.type === 'speech', keepAsMusic: autoMusicOf(src) });
                if (src && src.audioKey !== key) {
                    src.audioKey = key;
                    pinnedChanged = true;
                }
                noteClipInfo(key, src);
                finish(i, url);
            } catch (e) {
                if (e instanceof GenerationStopped) {
                    cancel();
                    break;
                }
                console.error(LOG, e);
                if (firstError) {
                    firstError = false;
                    toastr.error(String(e.message ?? e), 'MultiCast TTS');
                }
                finish(i, null);
            }
        }
        // cancelled: release anyone still waiting (resolving twice is a no-op for finished ones)
        if (!isActive()) {
            for (const r of results) r.resolve(null);
        }
    }
    const workers = Math.min(limit, lines.length);
    running = workers;
    for (let w = 0; w < workers; w++) {
        worker().finally(() => { if (--running === 0) doneResolve(pinnedChanged); });
    }
    if (!workers) doneResolve(false);
    return { promises: results.map(r => r.p), done };
}

/** Script lines that will actually be voiced, with their voice and final TTS text. */
/** Names the user's character goes by in this chat (selected persona + names on the user's messages). */
function userCharacterNames() {
    const ctx = SillyTavern.getContext();
    const names = new Set([normName(ctx.name1), '{{user}}', 'user']);
    for (const m of ctx.chat ?? []) if (m?.is_user && m.name) names.add(normName(m.name));
    return names;
}

const SFX_STOP_VOICE = 'sfx-stop'; // marks a "[stop]" line: it has no audio, it only ends the repeating sounds
function buildPlayableLines(script, { keepThoughts = false } = {}) {
    const s = getSettings();
    return script
        .filter(l => keepThoughts || s.includeThoughts || l.type !== 'thought')
        .filter(l => keepThoughts || listenAllows(l))
        .filter(l => l.type !== 'sfx' || keepThoughts || sfxPlayable(l))
        .filter(l => !sfxBlocked(l))
        .map(l => (isSfxStop(l)
            ? { src: l, voiceId: SFX_STOP_VOICE, ttsText: '' }
            : (() => {
                const voiceId = pickVoice(l) || (localSfxFor(l) ? 'local-sfx' : '');
                return { src: l, voiceId, ttsText: buildTtsText(l, voiceId) };
            })()))
        .filter(l => l.voiceId || l.src.audioKey);
}

function savePinsWhenDone(done, messageId) {
    const chatAtStart = SillyTavern.getContext().chat;
    done.then((changed) => {
        const ctxNow = SillyTavern.getContext();
        if (changed && messageId !== null && ctxNow.chat === chatAtStart) {
            ctxNow.saveChat();
            redecorateMessage(messageId);
        }
    });
}

const PACING = {
    natural: { same: 250, change: 650, thought: 150, perChar: 12, narrMax: 1500, between: 1200 },
    slow: { same: 450, change: 1000, thought: 250, perChar: 20, narrMax: 2500, between: 2000 },
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Breathing room before a line: longer when the speaker changes or there's narration in between
 * (roughly the time it takes to read that narration).
 */
/** The 호흡 sliders as one profile, or null when every in-message pause is 0 ("바로 이어서"). */
function pacingProfile() {
    const s = getSettings();
    const n = (v) => Math.max(0, Number(v) || 0);
    const same = n(s.pauseSame), change = n(s.pauseChange), narr = n(s.pauseNarr);
    if (!same && !change && !narr) return null;
    return { same, change, thought: Math.round(Math.min(same, change) * 0.5), perChar: 12 * narr, narrMax: 1500 * narr };
}

function pauseBetweenMessages() {
    return Math.max(0, Number(getSettings().pauseBetween) || 0);
}

function pauseBefore(prev, cur, narrChars) {
    const p = pacingProfile();
    if (!p || !prev) return 0;
    let ms = normName(prev.speaker) === normName(cur.speaker) ? p.same : p.change;
    if (cur.type === 'thought' || prev.type === 'thought') ms += p.thought;
    if (narrChars > 0) ms += Math.min(p.narrMax, narrChars * p.perChar);
    return ms;
}

/** Next message to go on to (skips system/empty ones). */
function nextPlayableMessage(messageId) {
    const chat = SillyTavern.getContext().chat ?? [];
    for (let j = messageId + 1; j < chat.length; j++) {
        const m = chat[j];
        if (m && isVoiceableMessage(m) && getMessageText(m)) return j;
    }
    return null;
}

/**
 * @param {number|null} messageId message to play (null = loose script, e.g. a single-line preview)
 * @param {object} opts
 * @param {boolean} [opts.force] re-classify even if a cached script exists
 * @param {Array} [opts.script] play this script instead of the message's stored one
 */
/** Does this message already have voice audio saved on this device (current language mode)? */
function hasSavedAudio(messageId) {
    const script = getStoredEntry(SillyTavern.getContext().chat?.[messageId])?.script;
    return Array.isArray(script) && script.some(l => l?.audioKey && storeIndex?.[l.audioKey]);
}

/** Nearest message before/after this one that already has saved audio (user or bot). */
function adjacentSavedMessage(messageId, dir) {
    const chat = SillyTavern.getContext().chat ?? [];
    for (let j = messageId + dir; j >= 0 && j < chat.length; j += dir) {
        if (chat[j] && isVoiceableMessage(chat[j]) && hasSavedAudio(j)) return j;
    }
    return null;
}

/** Go on to another message after a short breath (cancelled if the user stopped/started something meanwhile). */
function hopTo(target, opts) {
    if (autoHolds.size) return; // 이어 듣기 waits while another extension holds auto play
    const sessAtEnd = session;
    const chatAtEnd = SillyTavern.getContext().chat;
    setTimeout(() => {
        if (session !== sessAtEnd || SillyTavern.getContext().chat !== chatAtEnd || playingMessageId !== null) return;
        document.querySelector(`#chat .mes[mesid="${target}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        playMessage(target, opts);
    }, opts?.quick ? 150 : pauseBetweenMessages());
}

/**
 * @param {object} [opts.savedOnly] play only lines whose audio is already saved (never classifies or generates)
 * @param {number|'last'} [opts.startAt] line to start from
 */
async function playMessage(messageId, { force = false, script: givenScript = null, savedOnly = false, startAt = 0, fromLine = null } = {}) {
    const s = getSettings();
    if (!s.enabled) return;
    const generationAtStart = generationEpoch;
    if (savedOnly) await loadIndex();

    // a background sound left by the message just before this one keeps playing into it
    const carry = ambientMsg !== null && messageId !== null && messageId > ambientMsg && messageId - ambientMsg <= 2 && !startAt;
    stopPlayback({ keepAmbient: carry });
    if (carry) { clearTimeout(ambientTimer); ambientTimer = null; }
    const mySession = session;
    playingMessageId = messageId;
    apiSetPlaying(messageId);
    if (messageId !== null) setButtonState(messageId, true);
    let failed = false;
    let crossDir = 0; // ⏭ on the last line → +1, ⏮ on the first line → -1

    try {
        let script = givenScript;
        if (!script && savedOnly) script = getStoredEntry(SillyTavern.getContext().chat[messageId])?.script ?? [];
        if (!script) {
            const cachedBefore = getStoredEntry(SillyTavern.getContext().chat[messageId]);
            if (force || !cachedBefore) {
                setStatus(messageId, '<i class="fa-solid fa-spinner fa-spin"></i> 대사 분류 중…');
            }
            script = await getScript(messageId, { force });
        }
        if (mySession !== session || generationAtStart !== generationEpoch) return;

        if (generationAtStart !== generationEpoch) return;
        let lines = buildPlayableLines(script, { keepThoughts: !!givenScript });
        if (savedOnly) lines = lines.filter(l => keyHasAudio(l.src.audioKey) || l.voiceId === SFX_STOP_VOICE);
        // ⏯ going on from a line heard before: only that line and the ones after it (nothing earlier is made or played)
        if (fromLine !== null && script[fromLine]) {
            const at = lines.findIndex(l => l.src === script[fromLine]);
            if (at > 0) lines = lines.slice(at);
        }
        if (!lines.length) {
            if (script.length && !s.maleVoiceId && !s.femaleVoiceId && !s.unknownVoiceId) {
                toastr.warning('목소리가 설정되지 않았어요. 확장 설정에서 기본 목소리를 골라주세요.', 'MultiCast TTS');
            } else {
                toastr.info('읽을 대사가 없어요.', 'MultiCast TTS');
            }
            setStatus(messageId, '대사 없음', 'done');
            return;
        }

        const total = lines.length;
        let ready = 0;
        let playingIndex = -1;
        const render = () => {
            if (mySession !== session || generationAtStart !== generationEpoch) return;
            const gen = ready < total ? `<i class="fa-solid fa-spinner fa-spin"></i> 음성 만드는 중 ${ready}/${total}` : '';
            if (playingIndex < 0) {
                setStatus(messageId, gen || '<i class="fa-solid fa-spinner fa-spin"></i> 준비 중…');
            } else {
                setStatus(messageId, `<span class="vc_skip fa-solid fa-backward-step" data-d="-1" title="이전 대사"></span> <i class="fa-solid fa-volume-high"></i> ${playingIndex + 1}/${total} <span class="vc_skip fa-solid fa-forward-step" data-d="1" title="다음 대사"></span>${gen ? ` · ${gen}` : ''}`, 'play');
            }
        };
        render();

        console.debug(LOG, 'playing lines:', lines);
        const { promises: audioPromises, done } = synthesizeAll(
            lines.map(l => ({ text: l.ttsText, voiceId: l.voiceId, src: l.src })),
            mySession,
            (n) => { ready = n; render(); },
        );
        // newly generated audio gets pinned to the script lines → save so replays use exactly this take
        savePinsWhenDone(done, messageId);

        let hlCursor = 0;
        let prevPlayed = null;
        playCtl.jump = null;
        const root = messageId !== null ? document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`) : null;
        const first = startAt === 'last' ? lines.length - 1 : Math.min(Math.max(0, Number(startAt) || 0), lines.length - 1);
        let jumped = first > 0;
        for (let i = first; i < audioPromises.length; i++) {
            if (generationAtStart !== generationEpoch) break;
            if (playCtl.jump !== null) {
                // ⏮ goes back one line (i was already moved forward by the loop), ⏭ just continues
                const d = playCtl.jump;
                playCtl.jump = null;
                jumped = true;
                if (d < 0) {
                    if (i - 2 < 0) { crossDir = -1; break; } // ⏮ on the first line → previous message
                    i -= 2;
                }
            }
            const url = await audioPromises[i];
            if (mySession !== session || generationAtStart !== generationEpoch) return;
            const fx = lines[i].src.type === 'sfx' ? parseSfx(lines[i].src.text) : null;
            if (fx?.stop) {
                // "[stop]": the repeating / background sounds end here
                await waitWhilePaused(mySession, generationAtStart);
                if (mySession !== session || generationAtStart !== generationEpoch) return;
                stopBedsNamed(fx.name);
                continue;
            }
            if (!url) continue;
            const lineText = lines[i].src.orig ?? lines[i].src.text;
            // 겹쳐 재생: a sound effect starts and the next line follows right away
            const loopSfx = !!fx && sfxIsBed(lines[i].src, fx);
            if (fx && (loopSfx || (sfxOverlaid(lines[i].src.audioKey) && !sfxMouthBusy(fx, lines, i)))) {
                await waitWhilePaused(mySession, generationAtStart);
                if (mySession !== session || generationAtStart !== generationEpoch) return;
                if (loopSfx) playBed(url, lines[i].src, fx); // loops under the voices till "[stop]", its seconds, or the message ends
                else playOverlay(url, lines[i].src, fx);
                continue;
            }
            if (jumped) {
                // jumped with ⏮/⏭: no breathing pause, and search the highlight from the right spot
                jumped = false;
                prevPlayed = null;
                hlCursor = root ? cursorBefore(root, messageId, lines.map(l => l.src), i) : 0;
            }
            // breathing room (setting): how much narration sits between the previous line and this one
            if (prevPlayed && pacingProfile()) {
                let narr = 0;
                if (root) {
                    try {
                        const r = findLineRanges(root, messageId, lineText, hlCursor)[0];
                        if (r?.vcStart !== undefined && r.vcStart >= hlCursor) narr = r.vcStart - hlCursor;
                    } catch { /* ignore */ }
                }
                await sleep(pauseBefore(prevPlayed, lines[i].src, narr));
                if (mySession !== session || generationAtStart !== generationEpoch) return;
            }
            await waitWhilePaused(mySession, generationAtStart);
            if (mySession !== session || generationAtStart !== generationEpoch) return;
            playingIndex = i;
            render();
            setNowPlaying({ messageId, line: lines[i].src, index: i, total: lines.length });
            if (messageId !== null) lastLine = { messageId, index: script.indexOf(lines[i].src) };
            const end = highlightLine(messageId, lineText, lines[i].src, hlCursor);
            if (end) hlCursor = end;
            prevPlayed = lines[i].src;
            if (!fx) setBedBoost(1, 200); // a voice: the background steps back
            await playUrl(url, mySession, lines[i].src, fx?.gain ?? 1, fx?.rate ?? 1);
            // "x3" on a sound that plays by itself (겹쳐 재생 off)
            for (let k = 1; fx && k < fx.count; k++) {
                if (mySession !== session || generationAtStart !== generationEpoch || playCtl.jump !== null) break;
                await sleep(110);
                await playUrl(url, mySession, lines[i].src, fx.gain, fx.rate);
            }
            if (mySession !== session || generationAtStart !== generationEpoch) return;
            if (!fx) setBedBoost(BED_GAP_BOOST, 350); // …and comes up a little in the gap
            // 한 줄씩: stop after each line and wait for ⏭ / ⏮ / ⏯
            if (generationAtStart === generationEpoch && getSettings().stepMode && playCtl.jump === null) {
                paused = true;
                updatePlayer();
                await waitWhilePaused(mySession, generationAtStart);
                if (mySession !== session || generationAtStart !== generationEpoch) return;
                if (playCtl.jump === null && i === audioPromises.length - 1) playCtl.jump = 1; // ⏯ on the last line → go on
                prevPlayed = null; // no extra breathing pause after a manual step
            }
        }
        if (playCtl.jump !== null && mySession === session) {
            if (playCtl.jump > 0) crossDir = 1; // ⏭ on the last line → next message
            playCtl.jump = null;
        }
    } catch (e) {
        failed = true;
        console.error(LOG, e);
        toastr.error(String(e.message ?? e), 'MultiCast TTS');
        if (mySession === session) setStatus(messageId, '<i class="fa-solid fa-triangle-exclamation"></i> 실패', 'error');
    } finally {
        if (mySession === session) {
            endMessageBeds(failed || generationAtStart !== generationEpoch ? null : messageId); // 배경에 깔린 소리
            clearHighlight();
            if (messageId !== null) {
                setButtonState(messageId, false);
                if (!failed) setStatus(messageId, generationAtStart !== generationEpoch ? '생성 대기열 중지됨' : '<i class="fa-solid fa-check"></i> 끝', 'done');
            }
            playingMessageId = null;
            currentAudio = null;
            paused = false;
            setNowPlaying(null);
            apiSetIdleSoon(failed ? 'error' : 'done');
            if (!failed && !givenScript && messageId !== null && generationAtStart === generationEpoch) {
                if (crossDir) {
                    // ⏮/⏭ past the edge: hop to the previous/next message that already has audio (no credits)
                    const target = adjacentSavedMessage(messageId, crossDir);
                    if (target !== null) hopTo(target, { savedOnly: true, startAt: crossDir < 0 ? 'last' : 0, quick: true });
                    else toastr.info(crossDir > 0 ? '다음에 저장된 음성이 없어요.' : '이전에 저장된 음성이 없어요.', 'MultiCast TTS', { timeOut: 1500 });
                } else if (getSettings().continuePlay) {
                    // 이어 듣기
                    if (getSettings().continueMode === 'all') {
                        const next = nextPlayableMessage(messageId);
                        if (next !== null) hopTo(next, {});
                    } else {
                        const next = adjacentSavedMessage(messageId, 1);
                        if (next !== null) hopTo(next, { savedOnly: true });
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// ▶ next to each line in the chat (only lines that already have audio → never costs credits)
// ---------------------------------------------------------------------------

const LINE_BTN = 'vc_line_play';

function readMode() {
    const m = getSettings().readMode;
    return m === 'all' || m === 'tap' ? m : 'off';
}

function lineButtonsOn() {
    const s = getSettings();
    // read mode shows ▶ unless the user hears lines by holding them instead
    return !!s.lineButtons || (readMode() !== 'off' && !s.holdToPlay);
}

// --- 대사 꾹 눌러서 듣기 ---

const HOLD_MS = 450; // a bit under the phone's own long-press menu
const HOLD_SLOP = 10; // px the finger may wander before the hold is cancelled
let holdState = null;
let suppressClickUntil = 0;

function caretAt(x, y) {
    if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(x, y);
        return r ? { node: r.startContainer, offset: r.startOffset } : null;
    }
    if (document.caretPositionFromPoint) {
        const p = document.caretPositionFromPoint(x, y);
        return p ? { node: p.offsetNode, offset: p.offset } : null;
    }
    return null;
}

/** Which script line was held: the line whose text range contains the press point. */
function lineIndexAt(messageId, root, script, point) {
    let cursor = 0;
    for (let index = 0; index < script.length; index++) {
        const line = script[index];
        if (!line) continue;
        let ranges = [];
        try { ranges = findLineRanges(root, messageId, line.orig ?? line.text, cursor); } catch { ranges = []; }
        if (ranges[0]?.vcEnd) cursor = ranges[0].vcEnd;
        for (const r of ranges) {
            try { if (r.comparePoint(point.node, point.offset) === 0) return index; } catch { /* other tree */ }
        }
    }
    return -1;
}

async function playHeldLine(mesEl, point) {
    const messageId = Number(mesEl.getAttribute('mesid'));
    const root = mesEl.querySelector('.mes_text');
    const message = SillyTavern.getContext().chat?.[messageId];
    if (Number.isNaN(messageId) || !root || !message || !isVoiceableMessage(message)) return;
    let script = getStoredEntry(message)?.script;
    if (!Array.isArray(script)) {
        toastr.info('대사 분류 중...', 'MultiCast TTS', { timeOut: 1500 });
        try { script = await getScript(messageId); } catch (e) {
            toastr.error(String(e.message ?? e), 'MultiCast TTS');
            return;
        }
    }
    const index = lineIndexAt(messageId, root, script, point);
    if (index < 0) return; // held narration, not a line
    navigator.vibrate?.(15);
    playScriptLine(messageId, index);
}

function setupHoldToPlay() {
    const cancel = () => {
        if (holdState) clearTimeout(holdState.timer);
        holdState = null;
    };
    document.addEventListener('pointerdown', (e) => {
        if (!getSettings().enabled || !getSettings().holdToPlay) return;
        if (e.button !== undefined && e.button !== 0) return;
        const textEl = e.target?.closest?.('#chat .mes .mes_text');
        if (!textEl || e.target.closest(`.${LINE_BTN}, a, button, input, textarea`)) return;
        cancel();
        const mesEl = textEl.closest('.mes');
        const x = e.clientX, y = e.clientY;
        holdState = {
            x, y,
            timer: setTimeout(() => {
                holdState = null;
                const point = caretAt(x, y);
                if (!point) return;
                suppressClickUntil = Date.now() + 700; // the release must not also toggle a translation
                window.getSelection?.()?.removeAllRanges?.();
                playHeldLine(mesEl, point);
            }, HOLD_MS),
        };
    }, true);
    document.addEventListener('pointermove', (e) => {
        if (holdState && Math.hypot(e.clientX - holdState.x, e.clientY - holdState.y) > HOLD_SLOP) cancel();
    }, true);
    for (const ev of ['pointerup', 'pointercancel', 'scroll', 'wheel']) document.addEventListener(ev, () => { if (holdState) cancel(); }, true);
    const swallow = (e) => {
        if (Date.now() < suppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
            if (e.type === 'click') suppressClickUntil = 0;
        }
    };
    window.addEventListener('click', swallow, true);
    window.addEventListener('contextmenu', swallow, true);
}
let linePlay = null; // { messageId, index }

function setLinePlaying(target) {
    $(`.${LINE_BTN}.vc_line_playing`).removeClass('vc_line_playing fa-circle-stop').addClass('fa-circle-play');
    linePlay = target;
    if (!target) return;
    $(`#chat .mes[mesid="${target.messageId}"] .${LINE_BTN}[data-line="${target.index}"]`)
        .addClass('vc_line_playing fa-circle-stop').removeClass('fa-circle-play');
}

function removeLineButtons(root) {
    if (!root) return;
    root.querySelectorAll(`.${LINE_BTN}`).forEach(el => el.remove());
    root.normalize();
}

/**
 * Messages that get ▶ / 꾹 누르기 / 📜: everything except real system notices.
 * Text a Quick Reply put in with /comment or /sys (narrator) counts too — it's story text, just shown differently.
 */
function isVoiceableMessage(message) {
    if (!message) return false;
    if (!message.is_system) return true;
    const type = String(message.extra?.type ?? '');
    if (type === 'comment' || type === 'narrator') return true;
    // a message hidden from the AI (👁 / /hide) is still a real line of the story → read it unless asked not to;
    // SillyTavern's own notices (help, welcome…) always carry a type and stay silent
    if (!type && String(message.mes ?? '').trim()) return !getSettings().skipHidden;
    return false;
}

function decorateMessage(messageId) {
    if (!lineButtonsOn()) return;
    const root = document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`);
    if (!root || root.querySelector(`.${LINE_BTN}`)) return;
    const message = SillyTavern.getContext().chat?.[messageId];
    if (!message || !isVoiceableMessage(message)) return;
    const script = getStoredEntry(message)?.script;
    if (!Array.isArray(script)) return;
    // once a script exists, every line that will be voiced gets a ▶ (hollow = not made yet, made on tap)
    const tappable = new Set(buildPlayableLines(script).map(l => l.src));
    if (!script.some(l => l?.audioKey || tappable.has(l))) return;
    let cursor = 0;
    script.forEach((line, index) => {
        if (!line) return;
        let ranges = [];
        try { ranges = findLineRanges(root, messageId, line.orig ?? line.text, cursor); } catch { /* ignore */ }
        if (ranges[0]?.vcEnd) cursor = ranges[0].vcEnd;
        if (!line.audioKey && !tappable.has(line)) return;
        for (const range of ranges) {
            const btn = document.createElement('span');
            btn.className = line.audioKey ? `${LINE_BTN} fa-solid fa-circle-play` : `${LINE_BTN} vc_line_new fa-regular fa-circle-play`;
            btn.dataset.line = String(index);
            btn.title = `${line.speaker || ''} 대사 ${line.audioKey ? '듣기' : '만들어서 듣기'}`.trim();
            btn.setAttribute('role', 'button');
            const at = range.cloneRange();
            at.collapse(true);
            at.insertNode(btn);
        }
    });
    if (linePlay?.messageId === Number(messageId)) setLinePlaying(linePlay);
}

function redecorateMessage(messageId) {
    removeLineButtons(document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`));
    decorateMessage(messageId);
    markScriptButton(messageId);
}

/** 📜 is bright when this message already has a script (for the current voice language), dim when it doesn't. */
function hasScriptFor(message) {
    const entry = getStoredEntry(message);
    if (!Array.isArray(entry?.script) || !entry.script.length) return false;
    if (entry.textHash) {
        const text = getMessageText(message);
        if (text && entry.textHash !== hashString(text) && !scriptStillFits(entry, text)) return false; // message changed since → would be made again
    }
    return true;
}

function markScriptButton(messageId) {
    const btns = document.querySelectorAll(`#chat .mes[mesid="${messageId}"] .vc_edit_btn`);
    if (!btns.length) return;
    const message = SillyTavern.getContext().chat?.[messageId];
    const has = !!message && isVoiceableMessage(message) && hasScriptFor(message);
    for (const b of btns) {
        b.style.opacity = '';
        b.classList.toggle('vc_has_script', has);
        b.classList.toggle('vc_no_script', !has); // hollow + faded (CSS, survives themes that force button opacity)
        b.title = has ? 'MultiCast TTS 대본 편집 (대본 있음)' : 'MultiCast TTS 대본 편집 (아직 대본 없음 — 열면 분류해요)';
    }
}

let scriptMarkTimer = null;
function markAllScriptButtons() {
    clearTimeout(scriptMarkTimer);
    scriptMarkTimer = setTimeout(() => {
        document.querySelectorAll('#chat .mes').forEach(mes => markScriptButton(Number(mes.getAttribute('mesid'))));
    }, 200);
}

function refreshLineButtons({ rebuild = false } = {}) {
    document.querySelectorAll('#chat .mes').forEach((mes) => {
        const root = mes.querySelector('.mes_text');
        if (rebuild || !lineButtonsOn()) removeLineButtons(root);
        decorateMessage(Number(mes.getAttribute('mesid')));
    });
}

let lineObserverTimer = null;
function watchChatForLineButtons() {
    const chat = document.getElementById('chat');
    if (!chat || typeof MutationObserver === 'undefined') return;
    new MutationObserver(() => {
        markAllScriptButtons();
        if (!lineButtonsOn()) return;
        clearTimeout(lineObserverTimer);
        lineObserverTimer = setTimeout(() => refreshLineButtons(), 300);
    }).observe(chat, { childList: true, subtree: true });
}

let lastLine = null; // { messageId, index } — the line heard last, so ⏭/⏮ can go on from there

/** Is this script line one that gets voiced (thought/sfx settings, has a voice)? */
function isVoicedLine(script, line) {
    return buildPlayableLines(script).some(l => l.src === line);
}

/**
 * From a line, find the next/previous line to hear: same message first, then neighbouring messages
 * that already have audio. `make` = lines without audio may be made on the spot (read-along mode).
 */
function findStepTarget(from, dir, make) {
    const chat = SillyTavern.getContext().chat ?? [];
    const ok = (script, line) => line && isVoicedLine(script, line)
        && (keyHasAudio(line.audioKey) || make);
    let mesId = from.messageId;
    let start = from.index + dir;
    for (let hops = 0; hops < 200 && mesId >= 0 && mesId < chat.length; hops++) {
        const script = getStoredEntry(chat[mesId])?.script;
        if (Array.isArray(script) && chat[mesId] && isVoiceableMessage(chat[mesId])) {
            if (start === null) start = dir > 0 ? 0 : script.length - 1;
            for (let j = start; j >= 0 && j < script.length; j += dir) {
                if (ok(script, script[j])) return { messageId: mesId, index: j };
            }
        }
        // only cross into messages that already have audio
        const next = adjacentSavedMessage(mesId, dir);
        if (next === null) return null;
        mesId = next;
        start = null;
    }
    return null;
}

/** ⏮/⏭ when no whole message is playing: hear the previous/next single line. */
function stepLine(dir, { quiet = false } = {}) {
    if (!lastLine) return false;
    const target = findStepTarget(lastLine, dir, readMode() !== 'off');
    if (!target) {
        if (!quiet) toastr.info(dir > 0 ? '다음에 들을 대사가 없어요.' : '이전에 들을 대사가 없어요.', 'MultiCast TTS', { timeOut: 1500 });
        return !quiet;
    }
    if (target.messageId !== lastLine.messageId) {
        document.querySelector(`#chat .mes[mesid="${target.messageId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    playScriptLine(target.messageId, target.index);
    return true;
}

async function playScriptLine(messageId, index, { singleOnly = false } = {}) {
    if (linePlay && linePlay.messageId === messageId && linePlay.index === index) {
        stopPlayback();
        return;
    }
    stopPlayback();
    lastLine = { messageId, index };
    const generationAtStart = generationEpoch;
    const mySession = session;
    const ctx = SillyTavern.getContext();
    const storedScript = getStoredEntry(ctx.chat[messageId])?.script;
    if (Array.isArray(storedScript)) fixUserSpeaker(storedScript, messageId);
    const line = storedScript?.[index];
    if (!line) return;
    // show which line was picked right away (the voice may still need a few seconds to be made)
    const pickRoot = document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`);
    highlightLine(messageId, line.orig ?? line.text, line, pickRoot ? cursorBefore(pickRoot, messageId, storedScript, index) : 0);
    if (isBlockedAdultKey(line.audioKey)) { clearHighlight(); return; }
    let url = line.audioKey ? await getCachedAudio(line.audioKey) : null;
    if (mySession !== session || generationAtStart !== generationEpoch) return;
    if (!url) {
        // read mode (or 이어 듣기 '전부'): make just this line now
        const localSfx = localSfxFor(line);
        const voiceId = pickVoice(line) || (localSfx ? 'local-sfx' : '');
        if (!voiceId) {
            toastr.warning('이 대사에 쓸 목소리가 없어요. 캐스트나 기본 목소리를 지정해 주세요.', 'MultiCast TTS');
            clearHighlight();
            return;
        }
        const $btn = $(`#chat .mes[mesid="${messageId}"] .${LINE_BTN}[data-line="${index}"]`);
        $btn.addClass('vc_line_loading fa-spinner fa-spin').removeClass('fa-circle-play');
        try {
            const made = await synthesize(buildTtsText(line, voiceId), voiceId, { ...voiceSettingsFor(line), localSfx, measure: line.type === 'speech', keepAsMusic: autoMusicOf(line) });
            line.audioKey = made.key;
            noteClipInfo(made.key, line);
            url = made.url;
            if (ctx.chat === SillyTavern.getContext().chat) ctx.saveChat();
        } catch (e) {
            console.error(LOG, e);
            toastr.error(String(e.message ?? e), 'MultiCast TTS');
        }
        redecorateMessage(messageId);
        if (!url) clearHighlight();
        if (mySession !== session || generationAtStart !== generationEpoch || !url) return;
    }
    if (!url) {
        clearHighlight();
        toastr.info('이 기기에는 이 대사 음성이 없어요. 🔊로 메시지를 재생하면 다시 만들어져요.', 'MultiCast TTS');
        return;
    }
    setLinePlaying({ messageId, index });
    apiSetPlaying(messageId);
    setNowPlaying({ messageId, line, index: null, total: null });
    const hlRoot = document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`);
    const script = getStoredEntry(ctx.chat[messageId])?.script ?? [];
    highlightLine(messageId, line.orig ?? line.text, line, hlRoot ? cursorBefore(hlRoot, messageId, script, index) : 0);
    await playUrl(url, mySession, line);
    if (mySession === session) {
        clearHighlight();
        setLinePlaying(null);
        currentAudio = null;
        paused = false;
        setNowPlaying(null);
        apiSetIdleSoon('done');
        // 이어 듣기 (not in 한 줄씩 mode): go on line by line, across messages that have audio
        const s = getSettings();
        if (!singleOnly && s.continuePlay && !s.stepMode && !autoHolds.size && generationAtStart === generationEpoch) {
            const make = s.continueMode === 'all'; // '이미 만든 음성만' never makes new audio (also in read mode)
            const target = findStepTarget({ messageId, index }, 1, make);
            if (target) {
                const nextLine = getStoredEntry(SillyTavern.getContext().chat[target.messageId])?.script?.[target.index];
                await sleep(target.messageId !== messageId
                    ? pauseBetweenMessages()
                    : pauseBefore(line, nextLine ?? line, 0) || 150);
                if (mySession !== session) return;
                if (target.messageId !== messageId) {
                    document.querySelector(`#chat .mes[mesid="${target.messageId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
                playScriptLine(target.messageId, target.index);
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Saved line audio of this chat, as a list
// ---------------------------------------------------------------------------

let clipPlayKey = null;

function setClipPlaying(key) {
    $('.vc_clip_play.vc_line_playing').removeClass('vc_line_playing fa-stop').addClass('fa-play');
    clipPlayKey = key;
    if (key) $(`.vc_clip_play[data-key="${key}"]`).addClass('vc_line_playing fa-stop').removeClass('fa-play');
}

function variantLabel(key) {
    if (key === 'display') return '화면';
    if (key === 'original') return '원문';
    if (String(key).startsWith('tr:')) return `번역·${String(key).slice(3)}`;
    return String(key);
}

function collectSavedLines() {
    const chat = SillyTavern.getContext().chat ?? [];
    const out = [];
    for (let mesId = chat.length - 1; mesId >= 0; mesId--) {
        const root = chat[mesId]?.extra?.[MODULE_NAME];
        if (!root) continue;
        const variants = root.variants ?? (Array.isArray(root.script) ? { display: root } : {});
        for (const [vKey, entry] of Object.entries(variants)) {
            (entry?.script ?? []).forEach((line) => {
                if (line?.audioKey && !isLocalSfxKey(line.audioKey)) out.push({ mesId, vKey, line });
            });
        }
    }
    return out;
}

async function playClip(key, line = null) {
    if (clipPlayKey === key) {
        stopPlayback();
        return;
    }
    stopPlayback();
    const mySession = session;
    const url = await getCachedAudio(key);
    if (mySession !== session) return;
    if (!url) {
        toastr.info('이 기기에는 저장된 음성이 없어요.', 'MultiCast TTS');
        return;
    }
    setClipPlaying(key);
    await playUrl(url, mySession, line);
    if (mySession === session) {
        setClipPlaying(null);
        currentAudio = null;
    }
}

async function downloadClip(item) {
    try {
        const blob = await getStore()?.getItem(item.line.audioKey);
        if (!blob) {
            toastr.info('이 기기에는 저장된 음성이 없어요.', 'MultiCast TTS');
            return;
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${safeFileName(item.line.speaker)}_${item.mesId}_${safeFileName(item.line.text).slice(0, 20)}.mp3`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
        toastr.error(String(e.message ?? e), 'MultiCast TTS');
    }
}

/** Delete one line's audio from this device and unpin it everywhere in this chat (next play makes it again). */
async function deleteClip(key) {
    const ctx = SillyTavern.getContext();
    if (clipPlayKey === key) stopPlayback();
    try { await getStore()?.removeItem(key); } catch { /* ignore */ }
    const index = await loadIndex();
    delete index[key];
    saveIndexSoon();
    if (memoryUrls.has(key)) {
        URL.revokeObjectURL(memoryUrls.get(key));
        memoryUrls.delete(key);
    }
    const touched = new Set();
    (ctx.chat ?? []).forEach((message, mesId) => {
        const root = message?.extra?.[MODULE_NAME];
        if (!root) return;
        const variants = root.variants ?? (Array.isArray(root.script) ? { display: root } : {});
        for (const entry of Object.values(variants)) {
            for (const line of entry?.script ?? []) {
                if (line?.audioKey === key) {
                    delete line.audioKey;
                    touched.add(mesId);
                }
            }
        }
    });
    if (touched.size) await ctx.saveChat();
    touched.forEach(id => redecorateMessage(id));
}

async function openSavedList() {
    const ctx = SillyTavern.getContext();
    if (!ctx.chat?.length) return openAllVoices(); // no chat open → the list across every bot
    const items = collectSavedLines();
    const index = await loadIndex();
    const speakers = [...new Set(items.map(i => i.line.speaker || '?'))].sort();

    const $box = $(`
        <div class="vc_saved vc_ui">
            <div class="vc_saved_head">
                <b>이 채팅에서 만든 대사 음성</b> <span class="vc_hint">${items.length}개</span>
                <span class="vc_btn vc_switch_list"><i class="fa-solid fa-folder-open"></i><span>모든 깡통 보기</span></span>
            </div>
            <div class="vc_saved_filters">
                <select class="vc_field vc_saved_speaker"><option value="">모든 캐릭터</option>${speakers.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('')}</select>
                <input class="vc_field vc_saved_search" type="search" placeholder="대사 검색" />
                <label class="vc_check vc_saved_favonly"><input type="checkbox" class="vc_saved_fav_only" /><span>⭐만</span></label>
            </div>
            <div class="vc_saved_list"></div>
        </div>`);
    const $list = $box.find('.vc_saved_list');

    const render = () => {
        const who = String($box.find('.vc_saved_speaker').val() ?? '');
        const q = String($box.find('.vc_saved_search').val() ?? '').trim().toLowerCase();
        const favOnly = $box.find('.vc_saved_fav_only').prop('checked');
        const shown = items.filter(i => (!who || (i.line.speaker || '?') === who)
            && (!favOnly || isFav(i.line.audioKey))
            && (!q || `${i.line.text} ${i.line.orig ?? ''}`.toLowerCase().includes(q)));
        if (!shown.length) {
            $list.html('<div class="vc_empty">저장된 대사 음성이 없어요. 메시지를 🔊로 한 번 재생하면 여기에 쌓여요.</div>');
            return;
        }
        $list.empty();
        let lastGroup = '';
        for (const item of shown) {
            const group = `${item.mesId}|${item.vKey}`;
            if (group !== lastGroup) {
                lastGroup = group;
                const name = ctx.chat[item.mesId]?.name ?? '';
                $list.append(`<div class="vc_saved_group" data-mes="${item.mesId}">#${item.mesId} ${escapeHtml(name)} <span class="vc_hint">· ${escapeHtml(variantLabel(item.vKey))}</span></div>`);
            }
            const missing = !index[item.line.audioKey];
            const $row = $(`
                <div class="vc_saved_row${missing ? ' vc_missing' : ''}">
                    <div class="vc_icon_btn vc_clip_play fa-solid fa-play" data-key="${escapeHtml(item.line.audioKey)}" title="듣기"></div>
                    <div class="vc_saved_text"><b>${escapeHtml(item.line.speaker || '?')}</b> ${escapeHtml(item.line.text)}${missing ? ' <span class="vc_hint">(이 기기에 없음)</span>' : ''}</div>
                    <div class="vc_icon_btn vc_clip_fav ${isFav(item.line.audioKey) ? 'vc_on fa-solid' : 'fa-regular'} fa-star" title="즐겨찾기 (시간이 지나도 안 지워져요)"></div>
                    <div class="vc_icon_btn vc_clip_dl fa-solid fa-download" title="mp3로 받기"></div>
                    <div class="vc_icon_btn vc_clip_del fa-solid fa-trash-can" title="이 음성 지우기"></div>
                </div>`);
            $row.find('.vc_clip_fav').on('click', async function () {
                const on = !isFav(item.line.audioKey);
                if (!(await setFav(item.line.audioKey, on, item.line))) return;
                $(this).toggleClass('vc_on fa-solid', on).toggleClass('fa-regular', !on);
                toastr.info(on ? '⭐ 즐겨찾기했어요. 시간이 지나도 안 지워져요.' : '즐겨찾기를 해제했어요.', 'MultiCast TTS', { timeOut: 1500 });
            });
            $row.find('.vc_clip_play').on('click', () => playClip(item.line.audioKey, item.line));
            $row.find('.vc_clip_dl').on('click', () => downloadClip(item));
            $row.find('.vc_clip_del').on('click', async () => {
                const ok = await ctx.Popup.show.confirm('MultiCast TTS', `${isFav(item.line.audioKey) ? '⭐ 즐겨찾기한 음성이에요. ' : ''}이 대사 음성을 지울까요? 다음에 메시지를 재생하면 새로 만들어져요(크레딧 사용).`);
                if (!ok) return;
                const key = item.line.audioKey;
                await deleteClip(key);
                for (let i = items.length - 1; i >= 0; i--) {
                    if (!items[i].line.audioKey || items[i].line.audioKey === key) items.splice(i, 1);
                }
                $box.find('.vc_saved_head .vc_hint').text(`${items.length}개`);
                render();
                toastr.success('지웠어요.', 'MultiCast TTS', { timeOut: 1200 });
            });
            $list.append($row);
        }
        if (clipPlayKey) setClipPlaying(clipPlayKey);
    };
    $box.find('.vc_saved_speaker').on('change', render);
    $box.find('.vc_saved_search').on('input', render);
    $box.find('.vc_saved_fav_only').on('change', render);
    let switchTo = null;
    $list.on('click', '.vc_saved_group', function () {
        const el = document.querySelector(`#chat .mes[mesid="${$(this).data('mes')}"]`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        else toastr.info('채팅을 위로 스크롤해서 그 메시지를 불러와 주세요.', 'MultiCast TTS');
    });
    render();

    themeProof($box[0]);
    const popup = new ctx.Popup($box, ctx.POPUP_TYPE.TEXT, '', {
        okButton: '닫기',
        wide: true,
        allowVerticalScrolling: true,
        leftAlign: true,
    });
    popup.dlg?.classList.add('vc_editor_popup');
    $box.find('.vc_switch_list').on('click', () => { switchTo = 'all'; popup.completeCancelled?.(); });
    await popup.show();
    if (clipPlayKey) stopPlayback();
    if (switchTo === 'all') setTimeout(() => openAllVoices(), 50);
}

// ---------------------------------------------------------------------------
// Bottom mini player — a little handle above the input; swipe it up (or tap) to open
// ---------------------------------------------------------------------------

/** Character color: the cast row's highlight color, else a soft pastel picked from the name. */
function characterColor(name) {
    const entry = name ? findCastEntry(name) : null;
    if (/^#[0-9a-f]{6}$/i.test(entry?.color ?? '')) return entry.color;
    let h = 0;
    for (const ch of String(name ?? '?')) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${h}, 70%, 72%)`;
}

let playerOpen = true;

/** The player lives in the page flow right above the input bar (re-docks if ST rebuilt it). */
function placePlayer() {
    const el = document.getElementById('vc_player');
    const form = document.getElementById('send_form');
    if (el && form && el.nextElementSibling !== form) form.parentElement?.insertBefore(el, form);
    // the player floats above the input bar, so its container must be the positioning box
    const box = el?.parentElement;
    if (box && box !== document.body && getComputedStyle(box).position === 'static') box.style.position = 'relative';
}

function setPlayerOpen(open) {
    playerOpen = !!open;
    placePlayer();
    $('#vc_player').attr('data-open', playerOpen ? '1' : '0');
}

function buildPlayer() {
    if (document.getElementById('vc_player')) return;
    const $p = $(`
        <div id="vc_player" class="vc_player" data-open="1" data-state="idle">
            <div class="vc_player_handle" title="MultiCast 플레이어 (위로 밀거나 눌러서 열기)">
                <span class="vc_handle_bar"></span>
                <span class="vc_eq vc_handle_eq"><i></i><i></i><i></i></span>
            </div>
            <div class="vc_player_card">
                <span class="vc_player_avatar"></span>
                <span class="vc_eq vc_player_eq"><i></i><i></i><i></i></span>
                <span class="vc_player_pos"></span>
                <div class="vc_player_btns">
                    <div class="vc_pbtn" data-act="prev" title="이전 대사"><i class="fa-solid fa-backward-step"></i></div>
                    <div class="vc_pbtn vc_pbtn_main" data-act="toggle" title="재생 / 일시정지"><i class="fa-solid fa-play"></i></div>
                    <div class="vc_pbtn" data-act="next" title="다음 대사"><i class="fa-solid fa-forward-step"></i></div>
                    <div class="vc_pbtn" data-act="stop" title="정지"><i class="fa-solid fa-stop"></i></div>
                    <div class="vc_pbtn vc_pbtn_step" data-act="step" title="한 줄씩 듣기 (⏭ 누를 때마다 한 대사)">1</div>
                    <div class="vc_pbtn vc_pbtn_follow" data-act="follow" title="지금 읽는 줄로 이동하고 계속 따라가기 (다시 누르거나 채팅을 직접 스크롤하면 꺼져요)"><i class="fa-solid fa-crosshairs"></i></div>
                    <div class="vc_pbtn" data-act="script" title="대본 편집 (재생 중인 메시지, 아니면 화면에 제일 크게 보이는 메시지)"><i class="fa-solid fa-scroll"></i></div>
                </div>
            </div>
        </div>`);
    const form = document.getElementById('send_form');
    if (form?.parentElement) form.parentElement.insertBefore($p[0], form);
    else $('body').append($p);
    placePlayer();

    $p.on('click', '.vc_player_handle', () => setPlayerOpen(!playerOpen));
    // the user scrolls the chat themselves → stop following
    $(document).on('wheel touchmove', '#chat', () => { if (followReading && !followScrolling) setFollowReading(false); });
    // pointerdown instead of click → reacts the moment the finger touches
    $p.on('pointerdown', '.vc_pbtn', function (e) {
        e.preventDefault();
        const act = $(this).data('act');
        if (act === 'toggle') togglePause();
        else if (act === 'stop') stopPlayback();
        else if (act === 'step') {
            getSettings().stepMode = !getSettings().stepMode;
            save();
            $('#voice_cast_step').prop('checked', getSettings().stepMode);
            toastr.info(getSettings().stepMode ? '한 줄씩 듣기: ⏭ 누를 때마다 한 대사씩' : '한 줄씩 듣기 끔', 'MultiCast TTS', { timeOut: 1500 });
            updatePlayer();
        }
        else if (act === 'follow') {
            if (followReading) { setFollowReading(false); toastr.info('🎯 따라가기 끔', 'MultiCast TTS', { timeOut: 1200 }); return; }
            if (playingMessageId === null && !readingSpot) { toastr.info('지금 읽고 있는 줄이 없어요.', 'MultiCast TTS', { timeOut: 1500 }); return; }
            setFollowReading(true);
            toastr.info(jumpToReading() ? '🎯 읽는 줄을 따라가요' : '🎯 읽는 줄을 화면에서 못 찾았어요', 'MultiCast TTS', { timeOut: 1200 });
        }
        else if (act === 'script') {
            const id = playingMessageId ?? mostVisibleMessageId();
            if (id !== null) openScriptEditor(id);
        }
        else if (act === 'prev') skipLine(-1);
        else if (act === 'next') skipLine(1);
    });

    // swipe: up on the handle opens, down on the card closes
    let startY = null;
    const el = $p[0];
    el.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
        if (startY === null) return;
        const dy = e.touches[0].clientY - startY;
        if (!playerOpen && dy < -25) { setPlayerOpen(true); startY = null; }
        else if (playerOpen && dy > 35) { setPlayerOpen(false); startY = null; }
    }, { passive: true });
    el.addEventListener('touchend', () => { startY = null; }, { passive: true });

    window.addEventListener('resize', placePlayer);
    $p.find('.vc_player_handle').attr('title', 'MultiCast 플레이어 (위로 밀거나 눌러서 열기)');
    applyPlayerSetting();
}

function applyPlayerSetting() {
    const on = !!getSettings().player && !!getSettings().enabled;
    $('#vc_player').toggle(on);
    if (on) placePlayer();
    updatePlayer();
}

function updatePlayer() {
    const $p = $('#vc_player');
    if (!$p.length) return;
    const busy = !!nowPlaying;
    $p.attr('data-state', !busy ? 'idle' : paused ? 'paused' : 'playing');
    const line = nowPlaying?.line;
    const isSfx = line?.type === 'sfx';
    const name = !busy ? 'MultiCast' : isSfx ? '효과음' : (line?.speaker || '?');
    const color = !busy ? 'hsl(36, 85%, 70%)' : characterColor(isSfx ? 'SFX' : line?.speaker);
    $p[0].style.setProperty('--vc-c', color);
    $p.find('.vc_player_avatar').text(isSfx ? '🔔' : [...name][0]?.toUpperCase() ?? '?').attr('title', name);
    $p.find('.vc_player_pos').text(busy && nowPlaying.total ? `${nowPlaying.index + 1}/${nowPlaying.total}` : '');
    $p.find('.vc_player_card').attr('title', busy ? `${name}${line?.type === 'thought' ? ' (속마음)' : ''}${paused ? ' · 일시정지' : ''}` : (getSettings().playerSeen ? '대기 중 · ⏯ 누르면 화면에 제일 크게 보이는 메시지 재생' : '대기 중 · ⏯ 누르면 마지막 메시지 재생'));
    $p.find('.vc_pbtn_step').toggleClass('vc_on', !!getSettings().stepMode);
    $p.find('.vc_pbtn_main i').attr('class', `fa-solid ${busy && !paused ? 'fa-pause' : 'fa-play'}`);
}

// ---------------------------------------------------------------------------
// Save a whole message as one mp3
// ---------------------------------------------------------------------------

function safeFileName(str) {
    return String(str ?? '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'voice';
}

/**
 * Render a message the way it plays: breathing pauses, sound effects layered under the voices
 * (겹쳐 재생), 🔁 sounds looping until the message ends (max 3, softer when stacked), cast volumes.
 * Returns { blob (wav), seconds, count } or null when the browser can't do it.
 */
async function mixMessageAudio(lines, urls, messageId) {
    const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!OAC) return null;
    const SR = 44100;
    const decoder = new OAC(1, SR, SR);
    const bufs = [];
    for (const url of urls) {
        if (!url) { bufs.push(null); continue; }
        try {
            bufs.push(await decoder.decodeAudioData(await (await fetch(url)).arrayBuffer()));
        } catch (e) {
            console.warn(LOG, 'mixdown: could not decode a line', e);
            bufs.push(null);
        }
    }
    if (!bufs.some(Boolean)) return null;

    const root = messageId !== null ? document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`) : null;
    const s = getSettings();
    const voices = [];  // { buf, at, gain }
    const beds = [];    // { buf, start, end, base, key }
    let t = 0.05;
    let prev = null;
    let cursor = 0;
    let count = 0;
    let rateIgnored = (Number(s.rate) || 1) !== 1;
    for (let i = 0; i < lines.length; i++) {
        const buf = bufs[i];
        const src = lines[i].src;
        const fx = src.type === 'sfx' ? parseSfx(src.text) : null;
        if (fx?.stop) {
            // "[stop]": the loops still going end here ("[stop: rain]" only that one)
            const wanted = new Set(sfxWords(fx.name));
            for (const b of beds) {
                if (b.end !== null && b.end <= t) continue;
                if (fx.name && !sfxWords(b.name).some(w => wanted.has(w))) continue;
                b.end = t; b.fade = 1.2;
            }
            continue;
        }
        if (!buf) continue;
        count++;
        if (fx && sfxIsBed(src, fx)) {
            const key = src.audioKey;
            if (beds.some(b => sameSfxTake(b.key, key) && (b.end === null || b.end > t))) continue; // same loop already going
            const live = beds.filter(b => b.end === null);
            if (live.length >= BED_MAX) { live[0].end = t; live[0].fade = 0.8; }
            const timed = fx.seconds > 0 && !fx.ongoing;
            beds.push({ buf, start: t, end: timed ? t + fx.seconds : null, fade: 0.7, base: castVolumeFor(src) * bedLevel(key) * fx.gain, key, name: fx.name, rate: fx.rate });
            continue;
        }
        if (fx && sfxOverlaid(src.audioKey)) {
            for (let k = 0; k < fx.count; k++) voices.push({ buf, at: t + k * (buf.duration + 0.11), gain: castVolumeFor(src) * 0.85 * fx.gain });
            continue;
        }
        const text = src.orig ?? src.text;
        let range = null;
        if (root) {
            try { range = findLineRanges(root, messageId, text, cursor)[0] ?? null; } catch { range = null; }
        }
        if (prev && pacingProfile()) {
            const narr = range?.vcStart !== undefined && range.vcStart >= cursor ? range.vcStart - cursor : 0;
            t += pauseBefore(prev, src, narr) / 1000;
        }
        if (range?.vcEnd) cursor = range.vcEnd;
        const own = Number(findCastEntry(src.speaker)?.rate);
        if (own > 0 && own !== 1) rateIgnored = true;
        voices.push({ buf, at: t, gain: castVolumeFor(src) * (fx?.gain ?? 1) });
        t += buf.duration;
        // a sound that plays by itself (겹쳐 재생 off): "x3" in a row
        for (let k = 1; fx && k < fx.count; k++) {
            voices.push({ buf, at: t + 0.11, gain: castVolumeFor(src) * fx.gain });
            t += 0.11 + buf.duration;
        }
        prev = src;
    }
    const end = t;
    for (const b of beds) {
        if (b.end === null) { b.end = end; b.fade = 1.8; }
    }
    const tail = Math.max(end, ...voices.map(v => v.at + v.buf.duration), ...beds.map(b => b.end + b.fade));
    const ctx = new OAC(1, Math.ceil((tail + 0.2) * SR), SR);
    for (const v of voices) {
        const node = ctx.createBufferSource();
        node.buffer = v.buf;
        const g = ctx.createGain();
        g.gain.value = v.gain;
        node.connect(g).connect(ctx.destination);
        node.start(v.at);
    }
    // loops: fade in, re-balance whenever another loop starts or stops, fade out at the end
    const points = [...new Set(beds.flatMap(b => [b.start, b.end]))].sort((a, b) => a - b);
    for (const b of beds) {
        const node = ctx.createBufferSource();
        node.buffer = b.buf;
        node.loop = true;
        if (b.rate > 0 && b.rate !== 1) node.playbackRate.value = b.rate;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, b.start);
        for (const p of points) {
            if (p < b.start || p >= b.end) continue;
            const n = beds.filter(o => o.start <= p && o.end > p).length;
            g.gain.setTargetAtTime(b.base * (BED_GAIN[Math.min(n, BED_GAIN.length) - 1] ?? 0.65), p, 0.12);
        }
        g.gain.setTargetAtTime(0, b.end, b.fade / 4);
        node.connect(g).connect(ctx.destination);
        node.start(b.start);
        node.stop(b.end + b.fade + 0.1);
    }
    const out = await ctx.startRendering();
    return { blob: encodeWavMono(out.getChannelData(0), SR), seconds: out.duration, count, rateIgnored };
}

/** 16-bit mono WAV; scales down only if the mix would clip. */
function encodeWavMono(data, sampleRate) {
    let peak = 0;
    for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > peak) peak = a; }
    const k = peak > 0.98 ? 0.98 / peak : 1;
    const buf = new ArrayBuffer(44 + data.length * 2);
    const v = new DataView(buf);
    const str = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) {
        const x = Math.max(-1, Math.min(1, data[i] * k));
        v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    return new Blob([buf], { type: 'audio/wav' });
}

/** Ask which kind of file: plain mp3 (lines joined) or 들리는 그대로 (wav mix). Returns 'mp3' | 'wav' | null. */
async function chooseDownloadKind() {
    const ctx = SillyTavern.getContext();
    const html = `
        <div style="text-align:left">
            <h3 style="margin-top:0">어떤 파일로 받을까요?</h3>
            <p><b>🎵 mp3로 받기</b><br><span class="vc_hint">대사 음성만 순서대로 이어 붙여요. 파일이 작아서(1분에 1MB쯤) 게시판·커뮤니티에 올리기 좋아요. 대사 사이 쉼은 없고, 효과음은 겹치지 않고 차례로 한 번씩 들어가요.</span></p>
            <p><b>🎧 들리는 그대로 받기 (wav)</b><br><span class="vc_hint">재생할 때랑 똑같이 쉼·겹친 효과음·🔁 반복·캐스트 볼륨까지 섞어요. 파일이 커서(1분에 5MB쯤) mp3만 받는 사이트엔 못 올릴 수 있어요. 말하기 속도 설정은 반영되지 않아요.</span></p>
        </div>`;
    const MP3 = 2;
    const popup = new ctx.Popup(html, ctx.POPUP_TYPE.TEXT, '', {
        okButton: '🎧 들리는 그대로 (wav)',
        cancelButton: '취소',
        customButtons: [{ text: '🎵 mp3로 받기', result: MP3 }],
    });
    const r = await popup.show();
    if (r === MP3) return 'mp3';
    if (r === ctx.POPUP_RESULT?.AFFIRMATIVE || r === 1) return 'wav';
    return null;
}

async function downloadMessageAudio(messageId, scriptOverride = null, { kind = 'mp3' } = {}) {
    const generationAtStart = generationEpoch;
    const ctx = SillyTavern.getContext();
    const message = ctx.chat[messageId];
    if (!message) return;
    try {
        const script = scriptOverride ?? await getScript(messageId);
        if (generationAtStart !== generationEpoch) return;
        const lines = buildPlayableLines(script, { keepThoughts: !!scriptOverride });
        if (!lines.length) {
            toastr.info('저장할 대사가 없어요.', 'MultiCast TTS');
            return;
        }
        const total = lines.length;
        toastr.info(`음성 ${total}줄을 준비하고 있어요…`, 'MultiCast TTS', { timeOut: 2000 });
        const { promises, done } = synthesizeAll(
            lines.map(l => ({ text: l.ttsText, voiceId: l.voiceId, src: l.src })),
            session,
        );
        if (!scriptOverride) savePinsWhenDone(done, messageId);
        const urls = await Promise.all(promises);
        if (generationAtStart !== generationEpoch) return;
        // 들리는 그대로: mix pauses, overlapping / 🔁 looping sound effects and volumes into one file
        let mixed = null;
        try {
            if (kind === 'wav') mixed = await mixMessageAudio(lines, urls, messageId);
        } catch (e) {
            console.warn(LOG, 'mixdown failed, saving the plain joined file instead', e);
        }
        if (mixed) {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(mixed.blob);
            a.download = `${safeFileName(message.name)}_${messageId}.wav`;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            toastr.success(`들리는 그대로 저장했어요 (${mixed.count}/${total}줄, ${Math.round(mixed.seconds)}초).${mixed.rateIgnored ? ' 말하기 속도 설정은 파일에 반영되지 않아요.' : ''}`, 'MultiCast TTS');
            return;
        }
        const parts = [];
        for (const url of urls) {
            if (!url) continue;
            const clip = await (await fetch(url)).blob();
            if (clip.type && !/mpeg|mp3/i.test(clip.type)) {
                // e.g. Gemini voices come as wav: frames of different kinds cannot simply be glued together
                toastr.warning('mp3가 아닌 음성(예: Gemini 목소리)이 섞여 있어서 mp3로 이어 붙일 수 없어요. "들리는 그대로 wav"로 받아주세요.', 'MultiCast TTS', { timeOut: 9000 });
                return;
            }
            parts.push(await clip.arrayBuffer());
        }
        if (!parts.length) {
            toastr.error('음성을 만들지 못했어요.', 'MultiCast TTS');
            return;
        }
        // ElevenLabs returns MP3 frames with identical settings, so plain concatenation plays back fine
        const blob = new Blob(parts, { type: 'audio/mpeg' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${safeFileName(message.name)}_${messageId}.mp3`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        toastr.success(`mp3로 저장했어요 (${parts.length}/${total}줄).`, 'MultiCast TTS');
    } catch (e) {
        console.error(LOG, e);
        toastr.error(String(e.message ?? e), 'MultiCast TTS');
    }
}

// ---------------------------------------------------------------------------
// Message buttons
// ---------------------------------------------------------------------------

const BUTTON_HTML = '<div class="mes_button vc_play_btn fa-solid fa-volume-high" title="MultiCast TTS 재생 (Shift+클릭: 다시 분류)"></div>'
    + '<div class="mes_button vc_edit_btn fa-solid fa-scroll" title="MultiCast TTS 대본 편집"></div>';

const QUICK_HTML = `<div class="vc_quick_btns">${BUTTON_HTML}</div>`;

/** "Buttons on the message" option: CSS swaps which copy is visible (… menu or the message itself). */
function applyQuickButtons() {
    document.body.classList.toggle('vc_quick_on', !!getSettings().quickButtons);
}

function injectButtons() {
    // Template: every newly rendered message gets the buttons automatically
    const $tpl = $('#message_template .extraMesButtons');
    if ($tpl.length && !$tpl.find('.vc_play_btn').length) {
        $tpl.prepend(BUTTON_HTML);
    }
    const $tplHint = $('#message_template .mes_buttons .extraMesButtonsHint');
    if ($tplHint.length && !$('#message_template .vc_quick_btns').length) {
        $tplHint.before(QUICK_HTML);
    }
    // Already-rendered messages
    $('#chat .mes .extraMesButtons').each(function () {
        if (!$(this).find('.vc_play_btn').length) $(this).prepend(BUTTON_HTML);
    });
    $('#chat .mes .mes_buttons').each(function () {
        if ($(this).find('.vc_quick_btns').length) return;
        const $hint = $(this).find('.extraMesButtonsHint');
        if ($hint.length) $hint.before(QUICK_HTML);
    });
}

function onEditButtonClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const messageId = Number($(this).closest('.mes').attr('mesid'));
    if (Number.isNaN(messageId)) return;
    openScriptEditor(messageId);
}

function onButtonClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const messageId = Number($(this).closest('.mes').attr('mesid'));
    if (Number.isNaN(messageId)) return;

    if (playingMessageId === messageId && !e.shiftKey) {
        stopPlayback();
        return;
    }
    if (e.shiftKey) {
        reclassifyAndPlay(messageId);
        return;
    }
    if (readMode() !== 'off' && !isPrepared(messageId)) {
        prepareMessage(messageId);
        return;
    }
    playMessage(messageId);
}

/** Read mode: has this message been made ready (script, and in 'all' mode every line's audio)? */
function isPrepared(messageId) {
    const script = getStoredEntry(SillyTavern.getContext().chat[messageId])?.script;
    if (!Array.isArray(script)) return false;
    if (readMode() === 'tap') return true;
    return buildPlayableLines(script).every(l => l.src.audioKey);
}

/** Read mode: get the message ready for reading along — no editor, no playback, just ▶ next to the lines. */
async function prepareMessage(messageId) {
    const token = generationEpoch;
    if (readMode() === 'all') return preloadMessage(messageId, { readAlong: true });
    const show = (html, state) => { if (playingMessageId !== messageId) setStatus(messageId, html, state); };
    try {
        show('<i class="fa-solid fa-spinner fa-spin"></i> 대사 분류 중…');
        await getScript(messageId);
        if (token !== generationEpoch) return show('생성 대기열 중지됨', 'done');
        redecorateMessage(messageId);
        show('<i class="fa-solid fa-circle-play"></i> 준비됨 · 대사 ▶를 눌러 들어요', 'done');
    } catch (e) {
        console.error(LOG, 'prepare failed', e);
        show('<i class="fa-solid fa-triangle-exclamation"></i> 분류 실패', 'error');
    }
}

async function reclassifyAndPlay(messageId) {
    const ctx = SillyTavern.getContext();
    const cached = getStoredEntry(ctx.chat[messageId]);
    if (cached?.edited) {
        const ok = await ctx.Popup.show.confirm('MultiCast TTS', '직접 고친 대본이 있어요. 다시 분류하면 수정한 내용이 사라져요. 계속할까요?');
        if (!ok) return;
    }
    playMessage(messageId, { force: true });
}

// ---------------------------------------------------------------------------
// Auto play
// ---------------------------------------------------------------------------

/** A script that costs nothing (no AI call): 1인 모드, or voice tags the RP model already wrote. */
function prepareFreeScript(messageId) {
    const s = getSettings();
    const message = SillyTavern.getContext().chat?.[messageId];
    if (!message || message.is_user || !isVoiceableMessage(message) || s.voiceLang === 'translate') return;
    const free = soloOn() || (s.inlineTags && alignVoiceTags(message, getMessageText(message))?.missing.length === 0);
    if (free) getScript(messageId).catch(e => console.debug(LOG, 'free script failed', e));
}

async function onCharacterMessageRendered(messageId, type) {
    hideVoiceTagText(document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`));
    const token = generationEpoch;
    if (generationPaused) return;
    const s = getSettings();
    // free scripts (1인 모드 · the model's own voice tags) are made on arrival so the ▶ buttons are there to tap
    if (s.enabled && type !== 'first_message') prepareFreeScript(messageId);
    if (!s.enabled || (!s.autoPlay && !s.pregenerate && readMode() === 'off')) return;
    if (type === 'first_message') return;

    const ctx = SillyTavern.getContext();
    const message = ctx.chat[messageId];
    if (!message || message.is_user || message.is_system) return;

    const waitSec = Number(s.translationWaitSec) || 0;
    if (s.voiceLang === 'display' && waitSec > 0) {
        const until = Date.now() + waitSec * 1000;
        while (Date.now() < until && !getShownTranslation(ctx.chat[messageId])) {
            await new Promise(r => setTimeout(r, 300));
        }
    }
    // the chat might have changed while waiting
    if (SillyTavern.getContext().chat[messageId] !== message || token !== generationEpoch || generationPaused) return;
    if (readMode() !== 'off') prepareMessage(messageId);
    else if (s.autoPlay && !autoHolds.size) playMessage(messageId);
    else preloadMessage(messageId); // auto play on hold (another extension asked, e.g. during a call) → just get it ready
}

/**
 * /sys (narrator) and /comment from a Quick Reply arrive as USER_MESSAGE_RENDERED, not CHARACTER_MESSAGE_RENDERED,
 * so they never got the on-arrival prep a bot reply gets (free script → ▶ buttons, 📜 marked).
 * Same prep here — but never auto play (a QR result suddenly talking would be a surprise).
 */
function onQrMessageRendered(messageId) {
    const message = SillyTavern.getContext().chat?.[messageId];
    if (!message || message.is_user || !String(message.extra?.type ?? '').match(/^(?:comment|narrator)$/) || !isVoiceableMessage(message)) return;
    hideVoiceTagText(document.querySelector(`#chat .mes[mesid="${messageId}"] .mes_text`));
    const s = getSettings();
    if (generationPaused || !s.enabled) return;
    prepareFreeScript(messageId);
    if (readMode() !== 'off') prepareMessage(messageId);
    else if (s.pregenerate) preloadMessage(messageId);
    markScriptButton(messageId);
}

/** Classify + generate a message's audio in the background without playing it. */
async function preloadMessage(messageId, { readAlong = false } = {}) {
    const token = generationEpoch;
    const chatAtStart = SillyTavern.getContext().chat;
    const isActive = () => token === generationEpoch && !generationPaused && getSettings().enabled && SillyTavern.getContext().chat === chatAtStart
        && (readAlong ? readMode() === 'all' : getSettings().pregenerate);
    const show = (html, state) => { if (playingMessageId !== messageId) setStatus(messageId, html, state); };
    try {
        show('<i class="fa-solid fa-spinner fa-spin"></i> 미리 분류 중…');
        const script = await getScript(messageId);
        if (!isActive()) return show(null);
        const lines = buildPlayableLines(script);
        if (!lines.length) return show(null);
        const total = lines.length;
        show(`<i class="fa-solid fa-spinner fa-spin"></i> 미리 만드는 중 0/${total}`);
        const { done } = synthesizeAll(
            lines.map(l => ({ text: l.ttsText, voiceId: l.voiceId, src: l.src })),
            isActive,
            (n) => {
                show(`<i class="fa-solid fa-spinner fa-spin"></i> ${readAlong ? '음성 만드는 중' : '미리 만드는 중'} ${n}/${total}`);
                redecorateMessage(messageId); // ▶ shows up as soon as each line is ready
            },
        );
        savePinsWhenDone(done, messageId);
        await done;
        if (isActive()) show(readAlong ? '<i class="fa-solid fa-circle-play"></i> 준비됨 · 대사 ▶를 눌러 들어요' : '<i class="fa-solid fa-check"></i> 준비됨', 'done');
        else show(null);
    } catch (e) {
        console.error(LOG, 'preload failed', e);
        show('<i class="fa-solid fa-triangle-exclamation"></i> 미리 만들기 실패', 'error');
    }
}

// ---------------------------------------------------------------------------
// Settings UI
// ---------------------------------------------------------------------------

let voiceList = [];

function voiceOptionsHtml(selected) {
    const opts = ['<option value="">(없음)</option>'];
    for (const v of voiceList) {
        const g = (v.gender ? ` · ${v.gender}` : '') + (v.category ? ` · ${v.category}` : '');
        opts.push(`<option value="${v.id}"${v.id === selected ? ' selected' : ''}>${escapeHtml(v.name)}${g}</option>`);
    }
    if (selected && !voiceList.some(v => v.id === selected)) {
        opts.push(`<option value="${selected}" selected>(저장된 ID: ${selected.slice(0, 8)}…)</option>`);
    }
    return opts.join('');
}

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
}

// --- Voice sample preview (ElevenLabs' own sample clip — free, no credits) ---

let previewAudio = null;
let previewBtn = null;

function stopPreview() {
    previewAudio?.pause();
    previewAudio = null;
    $(previewBtn).removeClass('fa-circle-stop vc_previewing').addClass('fa-circle-play');
    previewBtn = null;
}

async function playVoicePreview(voiceId, btn) {
    if (previewBtn === btn) { stopPreview(); return; }
    stopPreview();
    if (!voiceId) {
        toastr.info('먼저 목소리를 골라주세요.', 'MultiCast TTS', { timeOut: 1500 });
        return;
    }
    if (!voiceList.length) await loadVoices(false).catch(() => {});
    const v = voiceList.find(x => x.id === voiceId);
    if (!v?.preview) {
        toastr.info(providerOf(voiceId) === 'elevenlabs' ? '이 목소리는 일레븐랩스에 샘플이 없어요.' : `${PROVIDER_LABEL[providerOf(voiceId)]} 목소리는 미리 듣기 샘플이 없어요. 대사를 한 줄 재생해서 들어보세요.`, 'MultiCast TTS', { timeOut: 2500 });
        return;
    }
    const audio = new Audio(v.preview);
    const master = Number(getSettings().volume);
    audio.volume = Math.min(1, Number.isNaN(master) ? 1 : Math.max(0, master));
    previewAudio = audio;
    previewBtn = btn;
    $(btn).addClass('fa-circle-stop vc_previewing').removeClass('fa-circle-play');
    audio.onended = () => { if (previewAudio === audio) stopPreview(); };
    audio.onerror = () => { if (previewAudio === audio) { stopPreview(); toastr.warning('샘플을 재생하지 못했어요.', 'MultiCast TTS'); } };
    audio.play().catch(() => { if (previewAudio === audio) stopPreview(); });
}

/** A small ▶ that plays the sample of whatever voice `getId()` returns. */
function previewButton(getId) {
    const $b = $('<div class="vc_voice_prev fa-solid fa-circle-play" title="목소리 샘플 듣기 (크레딧 안 씀)"></div>');
    $b.on('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        playVoicePreview(getId(), this);
    });
    return $b;
}

/** The one 🎧 sample row under "목소리 목록 불러오기": pick any voice and hear its sample. */
function addDefaultPreviewButtons() {
    const $sel = $('#voice_cast_preview_voice');
    if (!$sel.length || $sel.next('.vc_voice_prev').length) return;
    $sel.after(previewButton(() => String($sel.val() ?? '')));
    $sel.on('change', () => {
        // picking another voice while one plays → play the new one right away
        if (previewBtn) playVoicePreview(String($sel.val() ?? ''), $sel.next('.vc_voice_prev')[0]);
    });
}

// ---------------------------------------------------------------------------
// 내 효과음 (user sound files)
const CUSTOM_SFX_MAX_MB = 5;

/** 내 효과음: the list folds under its title (how many there are stays visible). */
function syncCustomSfxFold() {
    const s = getSettings();
    const open = !!s.customSfxOpen;
    const n = (s.customSfx ?? []).filter(c => !isMusicEntry(c)).length;
    $('#voice_cast_settings .vc_custom_sfx').toggleClass('vc_closed', !open);
    $('#voice_cast_settings .vc_custom_sfx_toggle').attr('aria-expanded', String(open));
    $('#voice_cast_settings .vc_custom_sfx_count').text(n ? `${n}개` : '없음');
}

function openCustomSfxList() {
    getSettings().customSfxOpen = true;
    syncCustomSfxFold();
}

function renderCustomSfxList() {
    const all = getSettings().customSfx ?? [];
    // music saved before the 🎵 list existed was a looping own sound with a 🎵 name
    for (const c of all) if (c && !c.music && c.loop && String(c.name ?? '').startsWith('🎵')) c.music = true;
    const list = all.filter(c => !isMusicEntry(c));
    const $list = $('#voice_cast_custom_sfx_list').empty();
    syncCustomSfxFold();
    renderBgmList(all.filter(isMusicEntry));
    if (!list.length) {
        $list.append('<div class="vc_hint vc_sub">아직 없어요.</div>');
        return;
    }
    const q = String($('#voice_cast_custom_sfx_search').val() ?? '').trim().toLowerCase();
    const hit = (c) => !q || `${c.name ?? ''} ${c.words ?? ''}`.toLowerCase().includes(q);
    const packs = customSfxPackNames();
    for (const name of packs) {
        const sounds = list.filter(c => sfxPackOf(c) === name);
        const shown = sounds.filter(hit);
        if (q && !shown.length) continue;
        const st = getSettings().sfxPackState?.[name] ?? {};
        const open = q ? true : !!st.open;
        const $group = $(`
            <div class="vc_sfx_pack${open ? '' : ' vc_closed'}${st.off ? ' vc_off' : ''}" data-pack="${escapeHtml(name)}">
                <div class="vc_sfx_pack_head">
                    <div class="vc_sfx_pack_toggle" role="button" tabindex="0" aria-expanded="${open}"><i class="fa-solid fa-chevron-right"></i><b></b><span class="vc_custom_sfx_count"></span></div>
                    <div class="vc_sfx_pack_btns">
                        <div class="vc_btn vc_sfx_pack_onoff" role="button" tabindex="0" title="이 묶음을 통째로 켜고 꺼요. 꺼 두면 지우지 않고 안 써요">${st.off ? '꺼짐' : '켜짐'}</div>
                        <div class="vc_btn vc_sfx_pack_export" role="button" tabindex="0" title="이 묶음만 팩 파일로 저장해요"><i class="fa-solid fa-file-export"></i></div>
                        <div class="vc_btn vc_sfx_pack_del" role="button" tabindex="0" title="이 묶음의 소리를 전부 지워요"><i class="fa-solid fa-trash-can"></i></div>
                    </div>
                </div>
                <div class="vc_sfx_pack_body"></div>
            </div>`);
        $group.find('.vc_sfx_pack_toggle b').text(name || '직접 추가');
        $group.find('.vc_sfx_pack_toggle .vc_custom_sfx_count').text(q ? `${shown.length} / ${sounds.length}개` : `${sounds.length}개`);
        const $body = $group.find('.vc_sfx_pack_body');
        if (open) {
            for (const c of shown) {
                const $row = $(`
                    <div class="vc_custom_sfx_row" data-id="${escapeHtml(c.id)}">
                        <div class="vc_icon_btn vc_custom_sfx_play fa-solid fa-play" title="들어보기"></div>
                        <input class="vc_field vc_custom_sfx_name" type="text" placeholder="이름" />
                        <input class="vc_field vc_custom_sfx_words" type="text" placeholder="영어 단어 (쉼표로)" />
                        <div class="vc_icon_btn vc_custom_sfx_adult" title="🔞 성인 소리 (🔞 성인 효과음을 켰을 때만 나와요)" style="font-size:0.9em;opacity:${c.adult ? 1 : 0.3};filter:${c.adult ? 'none' : 'grayscale(1)'}">🔞</div>
                        <div class="vc_icon_btn vc_custom_sfx_loop" title="🔁 반복: 켜면 이 소리는 그 메시지 대사가 끝날 때까지 작게 반복돼요" style="font-size:0.9em;opacity:${c.loop ? 1 : 0.3};filter:${c.loop ? 'none' : 'grayscale(1)'}">🔁</div>
                        <div class="vc_icon_btn vc_custom_sfx_del fa-solid fa-trash-can" title="지우기"></div>
                        <div class="vc_custom_sfx_more">
                            <div class="vc_btn vc_custom_sfx_who" role="button" tabindex="0" title="이 깡통(채팅 캐릭터)에서 이 소리를 낼 캐릭터를 골라요. 고르면 그 캐릭터들이 내는 소리에만 써요 (숨소리처럼 사람마다 달라야 하는 소리에). 아무도 안 고르면 누구에게나 써요. 깡통마다 따로 정해요."></div>
                            <div class="vc_btn vc_custom_sfx_lay" role="button" tabindex="0" title="이 소리만 따로 정해요. 기본: '효과음을 대사랑 겹쳐서 재생' 스위치를 따라요 · 겹침: 늘 대사 밑에 깔려요 · 차례: 늘 자기 차례에 따로 나와요">${customSfxLayLabel(c.lay)}</div>
                        </div>
                    </div>`);
                $row.find('.vc_custom_sfx_name').val(c.name ?? '');
                $row.find('.vc_custom_sfx_words').val(c.words ?? '');
                $row.find('.vc_custom_sfx_lay').toggleClass('vc_on', !!c.lay);
                const owners = sfxOwners(c);
                $row.find('.vc_custom_sfx_who').text(customSfxWhoLabel(c, owners)).toggleClass('vc_on', owners.length > 0 || sfxOffHere(c));
                $row.find('.vc_custom_sfx_more').prepend(`<select class="vc_field vc_custom_sfx_pack" title="이 소리를 다른 묶음으로 옮겨요">${customSfxPackOptions(name)}</select>`);
                $body.append($row);
            }
        }
        $list.append($group);
    }
    if (q && !$list.children().length) $list.append('<div class="vc_hint vc_sub">찾는 소리가 없어요.</div>');
}

/** Packs in the order they were added, "직접 추가" last. */
function customSfxPackNames() {
    const names = [];
    for (const c of (getSettings().customSfx ?? []).filter(x => !isMusicEntry(x))) {
        const n = sfxPackOf(c);
        if (n && !names.includes(n)) names.push(n);
    }
    if ((getSettings().customSfx ?? []).some(x => !isMusicEntry(x) && !sfxPackOf(x))) names.push('');
    return names;
}

function customSfxPackOptions(current) {
    const names = customSfxPackNames();
    if (!names.includes('')) names.push('');
    return [...names.map(n => `<option value="${escapeHtml(n)}"${n === current ? ' selected' : ''}>📁 ${escapeHtml(n || '직접 추가')}</option>`), '<option value="__new__">＋ 새 묶음…</option>'].join('');
}

const CUSTOM_SFX_LAYS = ['', 'over', 'turn'];
function customSfxLayLabel(lay) {
    return lay === 'over' ? '겹침' : lay === 'turn' ? '차례' : '겹침: 기본';
}

function customSfxWhoLabel(c, owners) {
    if (sfxOffHere(c)) return '🚫 이 깡통에선 안 씀';
    if (owners.length) return `🎭 ${owners.join(', ')}`;
    return c.voice ? '🗣️ 목소리가 연기' : '🎭 누구나';
}

/** The first name of every character in the cast of the bot that is open now, for "whose sound is this". */
function customSfxCastNames() {
    const userName = SillyTavern.getContext().name1;
    const names = [];
    for (const e of allCastEntries()) {
        const n = entryNames(e, userName)[0] ? String(e.names ?? '').split(',')[0].trim() : '';
        if (n && !names.includes(n)) names.push(n);
    }
    return names;
}

/** Pick, for the bot that is open now, which of its characters a sound is kept for. */
async function pickCustomSfxOwners(c) {
    const bot = currentBot();
    if (!bot) { toastr.info('캐릭터나 그룹 채팅을 연 다음에 골라 주세요. 깡통마다 따로 정해요.', 'MultiCast TTS'); return false; }
    const chosen = sfxOwners(c);
    const names = customSfxCastNames();
    for (const n of chosen) if (!names.includes(n)) names.push(n);
    const ctx = SillyTavern.getContext();
    const $box = $(`<div style="text-align:left">
        <h3 style="margin-top:0">${escapeHtml(c.name || c.words || '이 소리')}</h3>
        <div class="vc_hint vc_sub" style="margin-bottom:8px">${escapeHtml(bot.name)}에서 이 소리를 낼 캐릭터를 골라요. ${c.voice ? '고르지 않은 캐릭터는 자기 목소리로 직접 연기해요.' : '아무도 안 고르면 누구에게나 써요.'}</div>
        <label class="vc_check" style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" class="vc_sfx_off_here"${c.offBy?.[bot.key] ? ' checked' : ''}><span>🚫 이 깡통에서는 이 소리를 안 써요 (다른 깡통에서는 그대로 써요)</span></label>
        <label class="vc_check" style="display:flex;gap:8px;align-items:center;margin:6px 0 10px"><input type="checkbox" class="vc_sfx_voice"${c.voice ? ' checked' : ''}><span>🗣️ 사람 목소리 소리예요 (숨소리 · 신음 등): 고른 캐릭터에게만 써요. 아무도 안 고르면 안 쓰고, 그 캐릭터 목소리가 직접 연기해요. 모든 깡통에 적용돼요</span></label>
        ${names.map(n => `<label class="vc_check" style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" value="${escapeHtml(n)}"${chosen.includes(n) ? ' checked' : ''}><span>🎭 ${escapeHtml(n)}</span></label>`).join('')}
    </div>`);
    const popup = new ctx.Popup($box, ctx.POPUP_TYPE.CONFIRM, '', { okButton: '저장', cancelButton: '취소' });
    const result = await popup.show();
    if (result !== ctx.POPUP_RESULT.AFFIRMATIVE) return false;
    const picked = $box.find('input:checked').not('.vc_sfx_off_here, .vc_sfx_voice').map((_, el) => String(el.value)).get();
    if ($box.find('.vc_sfx_voice').prop('checked')) c.voice = true; else delete c.voice;
    if (!c.whoBy || typeof c.whoBy !== 'object') c.whoBy = {};
    c.whoBy[bot.key] = picked;
    if (!c.offBy || typeof c.offBy !== 'object') c.offBy = {};
    if ($box.find('.vc_sfx_off_here').prop('checked')) c.offBy[bot.key] = true; else delete c.offBy[bot.key];
    delete c.who; // the old single name for every bot is replaced by this bot's own list
    save();
    setTimeout(updateInlinePrompt, 0);
    return true;
}

let bgmPreview = null;
function stopBgmPreview() {
    try { bgmPreview?.pause(); } catch { /* ignore */ }
    bgmPreview = null;
    $('#voice_cast_bgm_list .vc_custom_sfx_play').removeClass('fa-stop').addClass('fa-play');
}

/** 🎵 배경음악: the pieces a scene can have under it. The second box is the mood word the classifier picks it by. */
function renderBgmList(list) {
    const $list = $('#voice_cast_bgm_list');
    if (!$list.length) return;
    stopBgmPreview();
    $list.empty();
    if (!list.length) {
        $list.append('<div class="vc_hint vc_sub">아직 없어요. 아래에서 만들거나 파일을 추가해 주세요.</div>');
        return;
    }
    for (const c of list) {
        const $row = $(`
            <div class="vc_custom_sfx_row vc_bgm_row" data-id="${escapeHtml(c.id)}">
                <div class="vc_icon_btn vc_custom_sfx_play fa-solid fa-play" title="들어보기 / 멈춤"></div>
                <input class="vc_field vc_custom_sfx_name" type="text" placeholder="메모 (어떤 음악인지)" />
                <input class="vc_field vc_custom_sfx_words" type="text" placeholder="분위기 이름 (영어) 예: calm music" title="깡통이 이 이름을 보고 장면에 맞는 음악을 골라요. 영어로 짧게." />
                <div class="vc_icon_btn vc_custom_sfx_del fa-solid fa-trash-can" title="지우기"></div>
            </div>`);
        $row.find('.vc_custom_sfx_name').val(c.name ?? '');
        $row.find('.vc_custom_sfx_words').val(c.words ?? '');
        $list.append($row);
    }
}

function syncBgmMaker() {
    const ready = musicGenReady();
    const s = getSettings();
    const [day, count] = Array.isArray(s.bgmAutoLog) ? s.bgmAutoLog : [0, 0];
    const used = day === today() ? count : 0;
    $('#voice_cast_bgm_auto').prop('disabled', !ready);
    $('#voice_cast_bgm_auto_row').toggle(ready && !!s.bgmAuto);
    $('#voice_cast_bgm_auto_hint').text(!ready
        ? '서버 플러그인(1.1.0 이상)이 연결돼 있어야 켤 수 있어요.'
        : s.bgmAuto
            ? `목록에 맞는 곡이 없으면 깡통이 분위기를 적고, 그 음악을 만들어서 목록에 넣어요. 다음부터는 그 곡을 다시 써요. 만들 때마다 크레딧이 들어요. (오늘 ${used}곡 만듦)`
            : '꺼 두면 목록에 있는 음악 중에서만 골라요. 켜면 장면에 맞는 음악을 새로 만들어요 (크레딧 사용).');
    $('#voice_cast_bgm_maker').toggleClass('vc_disabled_block', !ready);
    $('#voice_cast_bgm_maker_hint').text(ready
        ? '분위기를 영어로 적고 만들기를 누르면, 끊김 없이 반복되게 다듬어서 목록에 넣어요. 길수록 크레딧이 더 들어요 (10초에 약 150).'
        : soundPlugin.state === 'ready' && soundPlugin.key
            ? `지금 켜져 있는 플러그인(v${soundPlugin.version})은 음악을 아직 못 만들어요. 플러그인을 1.1.0 이상으로 업데이트하고 실리태번 서버를 껐다 켠 뒤, 🔔 효과음 탭에서 연결 확인을 다시 눌러 주세요.`
            : '음악을 새로 만들려면 MultiCast Sound 서버 플러그인(1.1.0 이상)이 필요해요. 🔔 효과음 탭에서 연결 확인을 눌러 주세요. 파일 추가는 플러그인 없이도 돼요.');
}

const BGM_FILE_MAX_MB = 20;

function bindBgmUI() {
    const s = getSettings();
    const status = t => $('#voice_cast_bgm_status').text(t ?? '');
    syncBgmMaker();
    $('#voice_cast_bgm_add').on('click', () => $('#voice_cast_bgm_file').trigger('click'));
    $('#voice_cast_bgm_file').on('change', async function () {
        const files = [...(this.files ?? [])];
        this.value = '';
        let added = 0;
        for (const file of files) {
            if (file.size > BGM_FILE_MAX_MB * 1024 * 1024) { status(`⚠️ ${file.name}: ${BGM_FILE_MAX_MB}MB보다 커서 건너뛰었어요.`); continue; }
            try {
                // a file of the user's own is kept as it is
                await saveMusicEntry(file, file.name.replace(/\.[^.]+$/, ''), { loopify: false });
                added++;
            } catch (e) {
                console.warn(LOG, e);
                status(`⚠️ ${file.name}: ${e?.message ?? '저장하지 못했어요.'}`);
            }
        }
        if (added) status(`음악 ${added}개를 추가했어요. 오른쪽 칸의 분위기 이름을 확인해 주세요.`);
    });
    let making = false;
    $('#voice_cast_bgm_make').on('click', async () => {
        if (making) return;
        const text = String($('#voice_cast_bgm_prompt').val() ?? '').trim();
        if (!text) { status('분위기를 영어로 적어 주세요.'); return; }
        if (!musicGenReady()) { syncBgmMaker(); status('MultiCast Sound 플러그인이 연결돼 있지 않아요.'); return; }
        making = true;
        status('🎵 만드는 중… (조금 걸려요)');
        try {
            const row = { who: 'music', text, secs: Number($('#voice_cast_bgm_secs').val()) || MUSIC_DEFAULT_SECONDS };
            const made = await directMake(row);
            if (!made?.url) return;
            const name = await saveMusicEntry(await (await fetch(made.url)).blob(), text);
            status(`🎵 "${name}"(으)로 목록에 넣었어요 · ${made.how}. ▶로 들어보고, 마음에 안 들면 지우고 다시 만들어요.`);
            $('#voice_cast_bgm_prompt').val('');
        } catch (e) {
            status(e instanceof GenerationStopped ? '생성이 멈춰 있어요. 위의 "음성 생성 중지"를 풀어 주세요.' : `⚠️ ${e?.message ?? e}`);
        } finally {
            making = false;
        }
    });
    $('#voice_cast_settings').on('vc:open', () => { syncBgmMaker(); });
}

function bindCustomSfxUI() {
    const s = getSettings();
    if (!Array.isArray(s.customSfx)) s.customSfx = [];
    renderCustomSfxList();
    $('#voice_cast_settings .vc_custom_sfx_toggle').on('click keydown', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        s.customSfxOpen = !s.customSfxOpen;
        save();
        syncCustomSfxFold();
    });
    // new sounds are shown right away
    $('#voice_cast_custom_sfx_file, #voice_cast_custom_sfx_pack').on('change', function () {
        if (this.files?.length) { openCustomSfxList(); save(); }
    });
    $('#voice_cast_custom_sfx_add').on('click', () => $('#voice_cast_custom_sfx_file').trigger('click'));
    $('#voice_cast_custom_sfx_file').on('change', async function () {
        const files = [...(this.files ?? [])];
        this.value = '';
        const st = getCustomSfxStore();
        if (!st) {
            toastr.error('이 브라우저에서는 파일을 저장할 수 없어요.', 'MultiCast TTS');
            return;
        }
        let added = 0;
        for (const file of files) {
            if (file.size > CUSTOM_SFX_MAX_MB * 1024 * 1024) {
                toastr.warning(`${file.name}: ${CUSTOM_SFX_MAX_MB}MB보다 커서 건너뛰었어요. 짧은 소리만 넣어주세요.`, 'MultiCast TTS');
                continue;
            }
            const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
            try {
                await st.setItem(id, file);
            } catch (e) {
                console.warn(LOG, e);
                toastr.error(`${file.name}: 저장하지 못했어요.`, 'MultiCast TTS');
                continue;
            }
            const base = file.name.replace(/\.[^.]+$/, '');
            const words = base.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
            s.customSfx.push({ id, name: base, words });
            added++;
        }
        if (added) {
            save();
            renderCustomSfxList();
            toastr.success(`내 효과음 ${added}개를 추가했어요. 영어 단어를 확인해 주세요.`, 'MultiCast TTS');
        }
    });
    $('#voice_cast_custom_sfx_export').on('click', () => exportSfxPack());
    $('#voice_cast_custom_sfx_import').on('click', () => $('#voice_cast_custom_sfx_pack').trigger('click'));
    $('#voice_cast_custom_sfx_pack').on('change', async function () {
        const file = this.files?.[0];
        this.value = '';
        if (file) await importSfxPack(file);
    });
    let searchTimer = 0;
    $('#voice_cast_custom_sfx_search').on('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(renderCustomSfxList, 200);
    });
    const packOfRow = (el) => String($(el).closest('.vc_sfx_pack').attr('data-pack') ?? '');
    const notKey = (e) => e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ';
    $('#voice_cast_custom_sfx_list')
        .on('click keydown', '.vc_sfx_pack_toggle', function (e) {
            if (notKey(e)) return;
            e.preventDefault();
            const st = sfxPackState(packOfRow(this));
            st.open = !st.open;
            save();
            renderCustomSfxList();
        })
        .on('click keydown', '.vc_sfx_pack_onoff', function (e) {
            if (notKey(e)) return;
            e.preventDefault();
            const st = sfxPackState(packOfRow(this));
            st.off = !st.off;
            save();
            renderCustomSfxList();
            setTimeout(updateInlinePrompt, 0);
        })
        .on('click keydown', '.vc_sfx_pack_export', function (e) {
            if (notKey(e)) return;
            e.preventDefault();
            exportSfxPack(packOfRow(this));
        })
        .on('click keydown', '.vc_sfx_pack_del', async function (e) {
            if (notKey(e)) return;
            e.preventDefault();
            const name = packOfRow(this);
            const gone = s.customSfx.filter(c => !isMusicEntry(c) && sfxPackOf(c) === name);
            if (!gone.length) return;
            const ok = await SillyTavern.getContext().Popup.show.confirm(`"${escapeHtml(name || '직접 추가')}" 묶음을 지울까요?`, `소리 ${gone.length}개가 지워져요. 되돌릴 수 없어요. 팩 파일로 받아 둔 적이 있으면 다시 불러올 수 있어요.`);
            if (!ok) return;
            const ids = new Set(gone.map(c => String(c.id)));
            s.customSfx = s.customSfx.filter(c => !ids.has(String(c.id)));
            if (s.sfxPackState) delete s.sfxPackState[name];
            save();
            for (const id of ids) {
                await getCustomSfxStore()?.removeItem(id).catch(() => {});
                const k = SFX_KEY_PREFIX + CUSTOM_SFX_PREFIX + id;
                if (memoryUrls.has(k)) { URL.revokeObjectURL(memoryUrls.get(k)); memoryUrls.delete(k); }
            }
            renderCustomSfxList();
            setTimeout(updateInlinePrompt, 0);
        })
        .on('change', '.vc_custom_sfx_pack', async function () {
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const c = s.customSfx.find(x => String(x.id) === String(id));
            if (!c) return;
            let to = String(this.value ?? '');
            if (to === '__new__') {
                const typed = await SillyTavern.getContext().Popup.show.input('새 묶음 이름', '이 소리를 넣을 묶음 이름을 적어 주세요.', '');
                to = String(typed ?? '').trim().slice(0, 60);
                if (!to) { renderCustomSfxList(); return; }
            }
            if (to) c.pack = to; else delete c.pack;
            sfxPackState(to).open = true;
            save();
            renderCustomSfxList();
            setTimeout(updateInlinePrompt, 0);
        });
    $('#voice_cast_custom_sfx_list, #voice_cast_bgm_list')
        .on('input change', '.vc_custom_sfx_name, .vc_custom_sfx_words', function () {
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const c = s.customSfx.find(x => String(x.id) === String(id));
            if (!c) return;
            if ($(this).hasClass('vc_custom_sfx_name')) c.name = String($(this).val());
            else c.words = String($(this).val());
            save();
            if (!$(this).hasClass('vc_custom_sfx_name')) setTimeout(updateInlinePrompt, 0);
        })
        .on('click', '.vc_custom_sfx_adult', function () {
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const c = s.customSfx.find(x => String(x.id) === String(id));
            if (!c) return;
            c.adult = !c.adult;
            save();
            $(this).css({ opacity: c.adult ? 1 : 0.3, filter: c.adult ? 'none' : 'grayscale(1)' });
            setTimeout(updateInlinePrompt, 0);
        })
        .on('click keydown', '.vc_custom_sfx_who', async function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const c = s.customSfx.find(x => String(x.id) === String(id));
            if (!c) return;
            if (await pickCustomSfxOwners(c)) {
                const owners = sfxOwners(c);
                $(this).text(customSfxWhoLabel(c, owners)).toggleClass('vc_on', owners.length > 0 || sfxOffHere(c));
            }
        })
        .on('click keydown', '.vc_custom_sfx_lay', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const c = s.customSfx.find(x => String(x.id) === String(id));
            if (!c) return;
            const next = CUSTOM_SFX_LAYS[(CUSTOM_SFX_LAYS.indexOf(c.lay ?? '') + 1) % CUSTOM_SFX_LAYS.length];
            if (next) c.lay = next; else delete c.lay;
            save();
            $(this).text(customSfxLayLabel(c.lay)).toggleClass('vc_on', !!c.lay);
        })
        .on('click', '.vc_custom_sfx_loop', function () {
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const c = s.customSfx.find(x => String(x.id) === String(id));
            if (!c) return;
            c.loop = !c.loop;
            save();
            $(this).css({ opacity: c.loop ? 1 : 0.3, filter: c.loop ? 'none' : 'grayscale(1)' });
        })
        .on('click', '.vc_custom_sfx_play', async function () {
            const id = $(this).closest('.vc_custom_sfx_row').data('id');
            const url = await getCachedAudio(SFX_KEY_PREFIX + CUSTOM_SFX_PREFIX + id, { preview: true });
            if (!url) {
                toastr.warning('파일을 찾을 수 없어요. 지우고 다시 추가해 주세요.', 'MultiCast TTS');
                return;
            }
            const audio = new Audio(url);
            const master = Number(getSettings().volume);
            audio.volume = Math.min(1, Number.isNaN(master) ? 1 : Math.max(0, master));
            if ($(this).closest('.vc_bgm_row').length) {
                // music is long: the button plays it on repeat (to hear the loop) and stops it again
                const mine = bgmPreview && bgmPreview._vcId === String(id);
                stopBgmPreview();
                if (mine) return;
                audio.loop = true;
                audio._vcId = String(id);
                bgmPreview = audio;
                $(this).removeClass('fa-play').addClass('fa-stop');
            }
            audio.play().catch(() => {});
        })
        .on('click', '.vc_custom_sfx_del', async function () {
            const id = String($(this).closest('.vc_custom_sfx_row').data('id'));
            s.customSfx = s.customSfx.filter(x => String(x.id) !== id);
            save();
            await getCustomSfxStore()?.removeItem(id).catch(() => {});
            const key = SFX_KEY_PREFIX + CUSTOM_SFX_PREFIX + id;
            if (memoryUrls.has(key)) {
                URL.revokeObjectURL(memoryUrls.get(key));
                memoryUrls.delete(key);
            }
            renderCustomSfxList();
        });
}

// 효과음 팩: all of 내 효과음 (sound + words + 🔞) in one .json file, to carry to another device
const SFX_PACK_FORMAT = 'multicast-tts-sfx-pack';

function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
    });
}

function dataUrlToBlob(dataUrl) {
    const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(dataUrl ?? ''));
    if (!m) return null;
    const type = m[1] || 'audio/mpeg';
    if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type });
    const bin = atob(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
}

/** All own sounds (each keeps its pack), or the sounds of one pack ('' = 직접 추가) as a pack of that name. */
async function exportSfxPack(onlyPack = null) {
    const one = typeof onlyPack === 'string';
    const list = (getSettings().customSfx ?? []).filter(c => !one || (!isMusicEntry(c) && sfxPackOf(c) === onlyPack));
    const st = getCustomSfxStore();
    if (!list.length || !st) {
        toastr.info('내보낼 내 효과음이 없어요.', 'MultiCast TTS');
        return;
    }
    const sounds = [];
    for (const c of list) {
        try {
            const blob = await st.getItem(c.id);
            if (!blob) continue;
            sounds.push({ name: c.name ?? '', words: c.words ?? '', adult: !!c.adult, loop: !!c.loop, ...(c.music ? { music: true } : {}), ...(c.lay ? { lay: c.lay } : {}), ...(c.voice ? { voice: true } : {}), ...(!one && c.pack ? { pack: c.pack } : {}), data: await blobToDataUrl(blob) });
        } catch (e) {
            console.warn(LOG, 'pack export: skipped', c.name, e);
        }
    }
    if (!sounds.length) {
        toastr.warning('소리 파일을 읽지 못했어요.', 'MultiCast TTS');
        return;
    }
    const json = JSON.stringify({ format: SFX_PACK_FORMAT, version: 1, ...(one && onlyPack ? { name: onlyPack } : {}), sounds });
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    const d = new Date();
    a.href = url;
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    a.download = one && onlyPack ? `MultiCast_SFX_${safeFileName(onlyPack).slice(0, 40) || 'pack'}.json` : `MultiCast_SFX_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toastr.success(`효과음 ${sounds.length}개를 팩 파일로 저장했어요.`, 'MultiCast TTS');
}

async function importSfxPack(file) {
    const s = getSettings();
    if (!Array.isArray(s.customSfx)) s.customSfx = [];
    const st = getCustomSfxStore();
    if (!st) {
        toastr.error('이 브라우저에서는 파일을 저장할 수 없어요.', 'MultiCast TTS');
        return;
    }
    let pack;
    try {
        pack = JSON.parse(await file.text());
    } catch {
        pack = null;
    }
    if (!pack || pack.format !== SFX_PACK_FORMAT || !Array.isArray(pack.sounds)) {
        toastr.error('MultiCast TTS 효과음 팩 파일이 아니에요.', 'MultiCast TTS');
        return;
    }
    // the pack's own name, else the file's name without "MultiCast_SFX_" and the extension
    const packName = String(pack.name ?? '').trim().slice(0, 60)
        || String(file.name ?? '').replace(/\.[^.]+$/, '').replace(/^MultiCast_SFX_/i, '').replace(/_/g, ' ').trim().slice(0, 60);
    let added = 0;
    let skipped = 0;
    for (const snd of pack.sounds) {
        const name = String(snd?.name ?? '').slice(0, 80);
        const words = String(snd?.words ?? '').slice(0, 300);
        // already have the same sound (same name + words) → skip, so loading a pack twice doesn't double it
        const lay = snd?.lay === 'over' || snd?.lay === 'turn' ? snd.lay : '';
        if (s.customSfx.some(c => (c.name ?? '') === name && (c.words ?? '') === words)) { skipped++; continue; }
        const blob = dataUrlToBlob(snd?.data);
        if (!blob || !/^audio\//.test(blob.type) || blob.size > CUSTOM_SFX_MAX_MB * 1024 * 1024) { skipped++; continue; }
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        try {
            await st.setItem(id, blob);
        } catch (e) {
            console.warn(LOG, e);
            skipped++;
            continue;
        }
        const into = snd?.music ? '' : String(snd?.pack ?? packName).trim().slice(0, 60);
        s.customSfx.push({ id, name, words, ...(snd?.adult ? { adult: true } : {}), ...(snd?.loop ? { loop: true } : {}), ...(snd?.music ? { music: true } : {}), ...(lay ? { lay } : {}), ...(snd?.voice ? { voice: true } : {}), ...(into ? { pack: into } : {}) });
        added++;
    }
    save();
    renderCustomSfxList();
    setTimeout(updateInlinePrompt, 0);
    if (added) toastr.success(`효과음 ${added}개를 불러왔어요.${skipped ? ` (${skipped}개는 이미 있거나 못 읽어서 건너뜀)` : ''}`, 'MultiCast TTS');
    else toastr.info('새로 넣을 효과음이 없었어요. (이미 다 있어요)', 'MultiCast TTS');
}

function renderVoiceSelects() {
    const s = getSettings();
    $('#voice_cast_male_voice').html(voiceOptionsHtml(s.maleVoiceId));
    $('#voice_cast_female_voice').html(voiceOptionsHtml(s.femaleVoiceId));
    $('#voice_cast_unknown_voice').html(voiceOptionsHtml(s.unknownVoiceId));
    $('#voice_cast_sfx_voice').html(voiceOptionsHtml(s.sfxVoiceId));
    const keep = $('#voice_cast_preview_voice').val();
    $('#voice_cast_preview_voice').html(voiceOptionsHtml(keep || '').replace('<option value="">(없음)</option>', '<option value="">목소리를 골라 샘플 듣기</option>'));
    songFillVoices();
    directFillVoices();
    renderCastList();
}

const openAdv = new Set(); // which cast rows have their acting panel open ("scope:index")

function castArray(scope) {
    return scope === 'bot' ? getBotCast(true) : getSettings().cast;
}

// --- 형광펜 색: our own colour wheel (the browser's colour input looks and works differently on every device) ---
const COLOR_DEFAULT = '#ffd54f';
const COLOR_SWATCHES = ['#ffd54f', '#ffb74d', '#ff8a65', '#f06292', '#ba68c8', '#9575cd', '#7986cb', '#64b5f6', '#4dd0e1', '#4db6ac', '#81c784', '#dce775'];

function hsvToHex(h, s, v) {
    const f = (n) => {
        const k = (n + h / 60) % 6;
        const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
        return Math.round(c * 255).toString(16).padStart(2, '0');
    };
    return `#${f(5)}${f(3)}${f(1)}`;
}

function hexToHsv(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? ''));
    if (!m) return null;
    const r = parseInt(m[1].slice(0, 2), 16) / 255, g = parseInt(m[1].slice(2, 4), 16) / 255, b = parseInt(m[1].slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h = (h * 60 + 360) % 360;
    }
    return { h, s: max ? d / max : 0, v: max };
}

function colorPickerHtml() {
    return `
            <div class="vc_color">
                <input type="hidden" class="vc_cast_color" />
                <div class="vc_color_swatches" role="radiogroup" aria-label="추천 색">
                    ${COLOR_SWATCHES.map(c => `<div class="vc_color_sw" role="radio" tabindex="0" data-c="${c}" style="background:${c}" title="${c}"></div>`).join('')}
                </div>
                <div class="vc_color_body">
                    <div class="vc_color_wheel_wrap">
                        <canvas class="vc_color_wheel" width="280" height="280" role="img" aria-label="색상표: 짚거나 끌어서 색을 골라요"></canvas>
                        <div class="vc_color_dot"></div>
                    </div>
                    <div class="vc_color_side">
                        <div class="vc_color_preview"><span class="vc_color_sample">“이렇게 칠해져요.”</span></div>
                        <div class="vc_hint vc_color_state"></div>
                        <input type="text" class="vc_field vc_color_hex" maxlength="7" placeholder="${COLOR_DEFAULT}" spellcheck="false" autocapitalize="off" autocomplete="off" title="색 코드를 직접 적어도 돼요" />
                        <div class="vc_btn vc_cast_color_reset" title="기본 형광펜 색으로"><i class="fa-solid fa-xmark"></i><span>기본색</span></div>
                    </div>
                </div>
            </div>`;
}

/** Hue goes round the circle, the colour gets paler toward the middle. Drawn once per canvas. */
function drawColorWheel(canvas) {
    if (!canvas || canvas.dataset.vcDrawn) return;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    const size = canvas.width, R = size / 2;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = x + 0.5 - R, dy = y + 0.5 - R;
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d > R) continue;
            const hex = hsvToHex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, Math.min(1, d / (R - 1)), 1);
            const i = (y * size + x) * 4;
            img.data[i] = parseInt(hex.slice(1, 3), 16);
            img.data[i + 1] = parseInt(hex.slice(3, 5), 16);
            img.data[i + 2] = parseInt(hex.slice(5, 7), 16);
            img.data[i + 3] = d > R - 1 ? Math.round((R - d) * 255) : 255; // soft edge
        }
    }
    ctx.putImageData(img, 0, 0);
    canvas.dataset.vcDrawn = '1';
}

/** Show `color` ('' = this character uses the default highlight) in the wheel, preview, code field and swatches. */
function syncColorPicker($row, color) {
    const $p = $row.find('.vc_color');
    if (!$p.length) return;
    drawColorWheel($p.find('.vc_color_wheel')[0]);
    const set = /^#[0-9a-f]{6}$/i.test(color ?? '');
    const hex = set ? color.toLowerCase() : '';
    $p.toggleClass('vc_color_unset', !set);
    $p.find('.vc_cast_color').val(hex || COLOR_DEFAULT);
    const hsv = hexToHsv(hex || COLOR_DEFAULT);
    const a = hsv.h * Math.PI / 180;
    $p.find('.vc_color_dot').css({ left: `${50 + Math.cos(a) * hsv.s * 50}%`, top: `${50 + Math.sin(a) * hsv.s * 50}%`, background: hex || COLOR_DEFAULT });
    const rgb = [1, 3, 5].map(i => parseInt((hex || COLOR_DEFAULT).slice(i, i + 2), 16));
    $p.find('.vc_color_sample').css('background-color', set ? `rgba(${rgb.join(', ')}, 0.4)` : '');
    $p.find('.vc_color_state').text(set ? '이 캐릭터 대사는 이 색으로 칠해져요.' : '기본 형광펜 색을 쓰는 중이에요. 색을 고르면 이 캐릭터만 바뀌어요.');
    const hexField = $p.find('.vc_color_hex')[0];
    if (hexField && document.activeElement !== hexField) hexField.value = hex;
    $p.find('.vc_color_sw').each(function () {
        const on = set && this.dataset.c === hex;
        this.classList.toggle('vc_on', on);
        this.setAttribute('aria-checked', String(on));
    });
}

/** A colour was picked: store it through the same hidden field the old colour input used, then redraw. */
function pickColor($row, hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
    $row.find('.vc_cast_color').val(hex.toLowerCase()).trigger('input');
    syncColorPicker($row, hex);
}

function bindColorPicker($root) {
    const fromPointer = (canvas, ev) => {
        const e = ev.originalEvent ?? ev;
        const r = canvas.getBoundingClientRect();
        const R = r.width / 2;
        if (!R) return;
        const dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
        const sat = Math.min(1, Math.sqrt(dx * dx + dy * dy) / R);
        pickColor($(canvas).closest('.vc_cast_row'), hsvToHex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, sat, 1));
    };
    let dragging = null;
    $root
        .on('pointerdown', '.vc_color_wheel', function (e) {
            dragging = this;
            try { this.setPointerCapture((e.originalEvent ?? e).pointerId); } catch { /* ignore */ }
            e.preventDefault();
            fromPointer(this, e);
        })
        .on('pointermove', '.vc_color_wheel', function (e) { if (dragging === this) fromPointer(this, e); })
        .on('pointerup pointercancel lostpointercapture', '.vc_color_wheel', () => { dragging = null; })
        .on('click keydown', '.vc_color_sw', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            pickColor($(this).closest('.vc_cast_row'), String(this.dataset.c));
        })
        .on('input', '.vc_color_hex', function () {
            let v = String(this.value ?? '').trim();
            if (v && !v.startsWith('#')) v = `#${v}`;
            if (/^#[0-9a-f]{6}$/i.test(v)) pickColor($(this).closest('.vc_cast_row'), v);
        });
}

/** The per-character settings panel (opened in its own window from the ⚙ on a cast row). */
function castAdvHtml() {
    return `
        <div class="vc_cast_adv">
            <div class="vc_row">
                <label>성격</label>
                <select class="vc_field vc_cast_temper" style="width:auto">
                    <option value="">기본 (대사대로)</option>
                    ${Object.entries(TEMPERS).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('')}
                </select>
            </div>
            <div class="vc_row">
                <label>감정 폭</label>
                <select class="vc_field vc_cast_range" style="width:auto">
                    <option value="">기본</option>
                    ${Object.entries(RANGE_LABELS).map(([k, l]) => `<option value="${k}">${k} · ${l}</option>`).join('')}
                </select>
                <span class="vc_hint vc_cast_range_hint"></span>
            </div>
            <div class="vc_row">
                <label>억양</label>
                <select class="vc_field vc_cast_accent" style="width:auto">
                    <option value="">없음</option>
                    ${ACCENTS.map(([tag, ko]) => `<option value="${tag}">${ko} · ${tag.replace(/ accent$/, '')}</option>`).join('')}
                    <option value="__custom__">✏️ 직접 입력</option>
                </select>
                <select class="vc_field vc_cast_accent_level" style="width:auto; display:none" title="억양을 얼마나 진하게 낼지">
                    ${Object.entries(ACCENT_LEVELS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}
                </select>
                <input type="text" class="vc_field vc_cast_accent_custom" style="flex:1 1 170px; min-width:0; width:auto; display:none" placeholder="예: thick Welsh accent" />
            </div>
            <div class="vc_hint vc_cast_accent_hint"></div>
            <input type="text" class="vc_field vc_cast_always" placeholder="항상 붙일 태그 (영어, 쉼표로) 예: soft-spoken, slow drawl" title="이 캐릭터 대사마다 [태그]로 붙어서 말투를 일정하게 잡아줘요. v3/v4 전용. 1~2개 추천." />
            <input type="text" class="vc_field vc_cast_note" placeholder="연기 메모 (선택) 예: 화나도 목소리 안 높임, 말끝을 흐림" />
            <label>형광펜 색</label>
            ${colorPickerHtml()}
            <label>음량: <span class="vc_cast_vol_val"></span></label>
            <input type="range" class="vc_cast_vol" min="0" max="2" step="0.05" />
            <label>속도: <span class="vc_cast_rate_val"></span></label>
            <input type="range" class="vc_cast_rate" min="0.7" max="1.5" step="0.05" />
            <label>Stability: <span class="vc_cast_stab_val"></span></label>
            <input type="range" class="vc_cast_stab" min="0" max="1" step="0.05" />
            <label>Similarity: <span class="vc_cast_sim_val"></span></label>
            <input type="range" class="vc_cast_sim" min="0" max="1" step="0.05" />
            <div class="vc_row">
                <span class="vc_hint">낮은 Stability = 감정 폭이 크고 들쭉날쭉 · 높으면 차분하고 일정해요.</span>
                <div class="vc_btn vc_cast_adv_reset"><i class="fa-solid fa-rotate-left"></i><span>공통 설정 따르기</span></div>
            </div>
        </div>`;
}

/** Show a stored accent in the three accent controls (list, strength, typed). */
function fillCastAccent($row, value, voiceId = '') {
    const a = splitAccent(value);
    const custom = a.custom !== undefined;
    $row.find('.vc_cast_accent').val(custom ? '__custom__' : a.preset);
    $row.find('.vc_cast_accent_level').val(custom ? '' : a.level).toggle(!custom && !!a.preset);
    $row.find('.vc_cast_accent_custom').val(custom ? a.custom : '').toggle(custom);
    const g = getSettings();
    const set = custom ? !!a.custom : !!a.preset;
    const provider = providerOf(voiceId);
    let hint = '';
    if (set && !g.useTags) hint = '⚠️ "감정 태그로 연기시키기"가 꺼져 있어서 억양이 안 붙어요. (🎬 연기 탭)';
    else if (set && provider === 'minimax') hint = '⚠️ MiniMax 목소리에는 억양 지시가 안 들어가요.';
    else if (set && provider !== 'gemini' && provider !== 'fish' && !modelInfo(g.model).tags) hint = '⚠️ 지금 고른 일레븐랩스 모델은 태그를 못 읽어서 억양이 안 먹혀요. v3 · v4에서 돼요.';
    else if (set) hint = '이 캐릭터 대사마다 억양 태그가 붙어요. 새로 만드는 음성부터 적용되고, 목소리에 따라 잘 나는 정도가 달라요.';
    $row.find('.vc_cast_accent_hint').text(hint).toggle(!!hint);
}

function fillCastAdv($row, entry) {
    const g = getSettings();
    const stab = entry.stability ?? null;
    const sim = entry.similarity ?? null;
    $row.find('.vc_cast_stab').val(stab ?? g.stability);
    $row.find('.vc_cast_sim').val(sim ?? g.similarity);
    $row.find('.vc_cast_stab_val').text(stab === null ? `공통 (${Math.round(g.stability * 100)}%)` : `${Math.round(stab * 100)}%`);
    $row.find('.vc_cast_sim_val').text(sim === null ? `공통 (${Math.round(g.similarity * 100)}%)` : `${Math.round(sim * 100)}%`);
    $row.find('.vc_cast_temper').val(entry.temper ?? '');
    $row.find('.vc_cast_range').val(entry.range ? String(entry.range) : '');
    $row.find('.vc_cast_range_hint').text(entry.range ? '' : `지금 ${rangeFor(entry)} · ${RANGE_LABELS[rangeFor(entry)]}`);
    $row.find('.vc_cast_note').val(entry.actingNote ?? '');
    $row.find('.vc_cast_always').val(entry.alwaysTags ?? '');
    fillCastAccent($row, entry.accent, entry.voiceId);
    syncColorPicker($row, /^#[0-9a-f]{6}$/i.test(entry.color ?? '') ? entry.color : '');
    const vol = entry.volume ?? null;
    $row.find('.vc_cast_vol').val(vol ?? 1);
    $row.find('.vc_cast_vol_val').text(vol === null ? '100%' : `${Math.round(vol * 100)}%`);
    const crate = entry.rate ?? null;
    $row.find('.vc_cast_rate').val(crate ?? 1);
    $row.find('.vc_cast_rate_val').text(crate === null ? '기본 (1배)' : `${Number(crate).toFixed(2).replace(/0$/, '')}배`);
}

/** ⚙ on a cast row → this character's settings in a window; 저장 keeps them, 취소 puts everything back. */
async function openCastAdvPopup(scope, i) {
    const ctx = SillyTavern.getContext();
    const list = castArray(scope);
    const entry = list?.[i];
    if (!entry) return;
    const before = structuredClone(entry);
    const name = String(entry.names ?? '').split(',')[0]?.trim() || '이름 없는 캐릭터';
    const $box = $(`
        <div class="vc_cast_popup vc_ui">
            <h3>🎭 <span class="vc_cast_popup_name"></span> 설정</h3>
            <div class="vc_cast_row" data-scope="${scope}" data-index="${i}">${castAdvHtml()}</div>
        </div>`);
    $box.find('.vc_cast_popup_name').text(name);
    const $row = $box.find('.vc_cast_row');
    const refill = () => { const e = castArray(scope)?.[i]; if (e) fillCastAdv($row, e); };
    refill();
    bindCastAdvHandlers($box);
    bindColorPicker($box);
    // re-read after changes that reset or recompute other fields
    $box.on('change', '.vc_cast_temper, .vc_cast_range', () => setTimeout(refill, 0));
    $box.on('click', '.vc_cast_color_reset, .vc_cast_adv_reset', () => setTimeout(refill, 0));
    themeProof($box[0]);
    const popup = new ctx.Popup($box, ctx.POPUP_TYPE.TEXT, '', { okButton: '저장', cancelButton: '취소', wide: false, leftAlign: true, allowVerticalScrolling: true });
    popup.dlg?.classList.add('vc_cast_popup_dlg');
    const result = await popup.show();
    if (result !== ctx.POPUP_RESULT.AFFIRMATIVE) {
        const cur = castArray(scope);
        if (cur?.[i]) {
            for (const k of Object.keys(cur[i])) delete cur[i][k];
            Object.assign(cur[i], before);
        }
    } else {
        toastr.success(`${name} 설정을 저장했어요.`, 'MultiCast TTS', { timeOut: 1500 });
    }
    save();
    renderCastList();
}

function renderCastList() {
    const s = getSettings();
    const bot = currentBot();

    const renderInto = ($list, list, scope) => {
        $list.empty();
        if (!list?.length) {
            $list.append('<div class="vc_hint">(비어 있어요)</div>');
            return;
        }
        list.forEach((entry, i) => {
            const moveTitle = scope === 'bot' ? '공통 캐스트로 옮기기 (모든 깡통에 적용)' : '이 깡통 캐스트로 옮기기';
            const hasCustom = ['stability', 'similarity', 'volume', 'rate', 'temper', 'range', 'actingNote', 'alwaysTags', 'accent', 'color'].some(k => (entry[k] ?? '') !== '');
            const $row = $(`
                <div class="vc_cast_row" data-index="${i}" data-scope="${scope}">
                    <input type="text" class="vc_field vc_cast_names" placeholder="이름, 별명 (쉼표로 구분)" />
                    <select class="vc_field vc_cast_gender">
                        <option value="u">?</option>
                        <option value="m">남</option>
                        <option value="f">여</option>
                    </select>
                    <select class="vc_field vc_cast_voice">${voiceOptionsHtml(entry.voiceId)}</select>
                    <div class="vc_cast_btns">
                        <div class="vc_cast_adv_toggle fa-solid fa-sliders ${hasCustom ? 'vc_custom' : ''}" title="이 캐릭터만 따로 설정 (성격 / 억양 / 형광펜 / 음량 / 속도 / Stability / Similarity)"></div>
                        ${scope === 'global' && !bot ? '' : `<div class="vc_cast_move fa-solid ${scope === 'bot' ? 'fa-globe' : 'fa-user-tag'}" title="${moveTitle}"></div>`}
                        <div class="vc_cast_delete fa-solid fa-trash-can" title="삭제"></div>
                    </div>
                </div>`);
            $row.find('.vc_cast_names').val(entry.names ?? '');
            $row.find('.vc_cast_gender').val(entry.gender ?? 'u');
            $list.append($row);
        });
    };

    if (bot) {
        $('#voice_cast_bot_cast_title').text(`🎭 이 깡통 캐스트 — ${bot.name}`);
        $('#voice_cast_bot_cast_block').show();
        $('#voice_cast_no_bot').hide();
        renderInto($('#voice_cast_bot_cast_list'), getBotCast(true), 'bot');
    } else {
        $('#voice_cast_bot_cast_block').hide();
        $('#voice_cast_no_bot').show();
    }
    renderInto($('#voice_cast_cast_list'), s.cast, 'global');
}

async function loadVoices(showToast = false) {
    try {
        voiceList = await fetchVoices();
        // ElevenLabs first (as before), then the other services, each by name
        const rank = { elevenlabs: 0, gemini: 1, minimax: 2, fish: 3 };
        voiceList.sort((a, b) => (rank[providerOf(a.id)] - rank[providerOf(b.id)]) || a.name.localeCompare(b.name));
        $('#voice_cast_key').toggleClass('success', !lastElevenError);
        renderVoiceSelects();
        if (showToast) toastr.success(`목소리 ${voiceList.length}개를 불러왔어요.`, 'MultiCast TTS');
    } catch (e) {
        console.warn(LOG, 'voice list failed', e);
        $('#voice_cast_key').removeClass('success');
        renderVoiceSelects();
        if (showToast) {
            const st = e?.status;
            toastr.error(`목소리 목록을 못 불러왔어요 (${st ? `HTTP ${st}` : '연결 오류'}). ${connectionErrorText(e)}`, 'MultiCast TTS', { timeOut: 12000 });
        }
        throw e;
    }
}

function connectionErrorText(e) {
    const st = e?.status;
    return st === 400 ? '실리태번에 ElevenLabs 키가 저장돼 있지 않아요. 🔑 버튼으로 키를 다시 넣어주세요.'
        : st === 404 ? '이 실리태번 버전에는 필요한 기능이 없어요. 실리태번 1.15.0 이상으로 업데이트해 주세요.'
        : st === 500 ? '일레븐랩스가 요청을 거절했거나 연결이 안 됐어요. 키가 맞는지(sk_로 시작, 권한: Text to Speech + Voices 읽기), 인터넷 연결을 확인해 주세요. 자세한 이유는 실리태번 서버 화면(콘솔)에 나와요.'
        : '실리태번 서버와 연결이 안 됐어요.';
}

/** 🔌 연결 확인: is the key saved, accepted by ElevenLabs, and are voices readable? (no credits used) */
async function checkConnection() {
    const $out = $('#voice_cast_conn_status');
    $out.attr('data-state', 'busy').text('확인 중…');
    try {
        await loadVoices(false);
        if (lastElevenError) throw lastElevenError; // this button is about ElevenLabs
        const eleven = voiceList.filter(v => providerOf(v.id) === 'elevenlabs');
        const own = eleven.filter(v => !['premade'].includes(v.category)).length;
        $out.attr('data-state', 'ok').text(`✅ 연결됐어요 · 목소리 ${eleven.length}개 (내 목소리 ${own}개) · 모델 ${modelInfo(getSettings().model).label}`);
        toastr.success('일레븐랩스 연결 OK!', 'MultiCast TTS', { timeOut: 2000 });
    } catch (e) {
        const st = e?.status;
        $out.attr('data-state', 'error').text(`❌ 연결 실패 (${st ? `HTTP ${st}` : '연결 오류'}) · ${connectionErrorText(e)}`);
    }
}

async function showLastScript() {
    const ctx = SillyTavern.getContext();
    let id = ctx.chat.length - 1;
    while (id >= 0 && !getStoredEntry(ctx.chat[id])) id--;
    if (id < 0) {
        toastr.info('아직 분류된 메시지가 없어요. 메시지의 📜 버튼으로 바로 편집할 수도 있어요.', 'MultiCast TTS');
        return;
    }
    openScriptEditor(id);
}

// ---------------------------------------------------------------------------
// Script editor
// ---------------------------------------------------------------------------

function voiceName(id) {
    if (id === SFXGEN_VOICE) return '효과음 모델';
    if (id === MUSICGEN_VOICE) return '음악 모델';
    return voiceList.find(v => v.id === id)?.name ?? (id ? `${id.slice(0, 8)}…` : '없음');
}

function editorRowHtml() {
    return `
    <div class="vc_edit_row">
        <div class="vc_edit_head">
            <select class="vc_field vc_e_type" title="종류">
                <option value="speech">💬 대사</option>
                <option value="thought">💭 속마음</option>
                <option value="sfx">🔔 효과음</option>
                <option value="sfxstop">🔇 반복 끄기</option>
            </select>
            <input type="text" class="vc_field vc_e_speaker" placeholder="화자" title="화자 이름 (캐스트 표와 매칭돼요)" />
            <select class="vc_field vc_e_gender" title="성별">
                <option value="u">?</option>
                <option value="m">남</option>
                <option value="f">여</option>
            </select>
            <select class="vc_field vc_e_voice" title="목소리 (자동 = 캐스트 표/성별로 결정)"></select>
            <input type="text" class="vc_field vc_e_tag" placeholder="태그 (예: angry)" title="감정/연기 태그. 비우면 태그 없이 읽어요" />
            <div class="vc_e_btns">
                <span class="vc_e_has fa-solid fa-circle-check" title="이 줄 음성이 이미 만들어져 있어요 (다시 들어도 크레딧 안 씀)" hidden></span>
                <div class="vc_icon_btn vc_e_play fa-solid fa-play" title="이 줄만 듣기 (저장된 음성이 있으면 그걸 재생)"></div>
                <div class="vc_icon_btn vc_e_regen fa-solid fa-dice" title="이 줄 음성 새로 뽑기 (크레딧 사용)"></div>
                <div class="vc_icon_btn vc_e_fav fa-regular fa-star" title="즐겨찾기 (시간이 지나도 안 지워져요)"></div>
                <div class="vc_icon_btn vc_e_dl fa-solid fa-download" title="이 줄 음성만 mp3로 받기 (▶로 먼저 들어서 만든 뒤)"></div>
                <div class="vc_icon_btn vc_e_up fa-solid fa-arrow-up" title="위로"></div>
                <div class="vc_icon_btn vc_e_down fa-solid fa-arrow-down" title="아래로"></div>
                <div class="vc_icon_btn vc_e_block fa-solid fa-ban" title="이 효과음 차단: 앞으로 이 이름의 소리는 어디서도 안 나와요 (🔔 효과음 탭에서 풀 수 있어요)"></div>
                <div class="vc_icon_btn vc_e_del fa-solid fa-trash-can" title="삭제"></div>
            </div>
        </div>
        <textarea class="vc_field vc_e_text" rows="2" placeholder="대사"></textarea>
        <div class="vc_e_beats" style="display:none"></div>
    </div>`;
}

function makeEditorRow(line) {
    const $row = $(editorRowHtml());
    $row.find('.vc_e_type').val(isSfxStop(line) ? 'sfxstop' : ['thought', 'sfx'].includes(line.type) ? line.type : 'speech');
    // 🔇 반복 끄기 is a sound line that says "[stop]": picking it writes that for you
    $row.find('.vc_e_type').on('change', function () {
        const $text = $row.find('.vc_e_text');
        const stopNow = parseSfx($text.val()).stop;
        if (this.value === 'sfxstop' && !stopNow) $text.val('[stop]').trigger('input');
        else if (this.value !== 'sfxstop' && stopNow) $text.val('').trigger('input');
    });
    $row.find('.vc_e_speaker').val(line.speaker ?? '');
    $row.find('.vc_e_gender').val(['m', 'f'].includes(line.gender) ? line.gender : 'u');
    $row.find('.vc_e_tag').val(line.tag ?? '');
    $row.find('.vc_e_text').val(line.text ?? '');
    if (line.orig) {
        $row.data('orig', line.orig);
        $row.find('.vc_e_text').attr('title', `원문: ${line.orig}`);
    }
    // 문장마다 연기: the cues inside the line travel with the row, and can be changed under it
    if (Array.isArray(line.parts)) $row.data('parts', [...line.parts]);
    $row.find('.vc_e_text').on('input', () => renderRowBeats($row));
    $row.find('.vc_e_type').on('change', () => renderRowBeats($row));
    $row.find('.vc_e_beats').on('input', '.vc_e_beat_tag', function () {
        const parts = [...($row.data('parts') ?? [])];
        parts[Number(this.dataset.i)] = String(this.value ?? '').replace(/[[\]]/g, '').trim();
        $row.data('parts', parts);
        updateRowBadge($row);
    });
    renderRowBeats($row, true);
    refreshRowVoiceSelect($row, line.voiceId ?? '');
    // remember which audio take belongs to this line, and what the line looked like when it was made
    if (line.audioKey) {
        $row.data('audioKey', line.audioKey);
        $row.data('sig', lineSignature(readEditorRow($row)));
    }
    updateRowBadge($row);
    return $row;
}

/** ✓ on rows whose voice is already made (and the line wasn't changed since). */
function updateRowBadge($row) {
    const key = $row.data('audioKey');
    const has = !!key && $row.data('sig') === lineSignature(readEditorRow($row)) && (storeIndex === null || keyHasAudio(key));
    const el = $row.find('.vc_e_has')[0];
    if (el) el.hidden = !has;
    const fav = has && isFav(key);
    $row.find('.vc_e_fav').toggleClass('vc_on fa-solid', fav).toggleClass('fa-regular', !fav).toggleClass('vc_disabled', !has);
    $row.find('.vc_e_dl').toggleClass('vc_disabled', !has).css('opacity', has ? '' : 0.25);
}

function lineSignature(line) {
    const cues = Array.isArray(line.parts) && line.parts.some(Boolean) ? [line.parts.join('|')] : [];
    return JSON.stringify([line.speaker, line.gender, line.type, line.tag, line.text, line.voiceId ?? '', ...cues]);
}

/**
 * 문장마다 연기 in the editor: one small tag field in front of every later sentence of a long line.
 * Empty = that sentence goes on in the delivery before it. Shown only while the switch is on.
 */
function renderRowBeats($row, first = false) {
    const $box = $row.find('.vc_e_beats');
    const type = $row.find('.vc_e_type').val();
    const text = String($row.find('.vc_e_text').val() ?? '').trim();
    const starts = getSettings().sentenceTags && !['sfx', 'sfxstop'].includes(type) ? lineBeats(text) : [0];
    if (starts.length < 2) {
        $box.hide().empty();
        return;
    }
    // the text was edited and now splits differently → keep the cues that still have a sentence
    // (when the row is first shown, cues that no longer fit were not being used — they are dropped)
    let old = Array.isArray($row.data('parts')) ? $row.data('parts') : [];
    if (first && old.length !== starts.length - 1) old = [];
    const parts = starts.slice(1).map((_, i) => String(old[i] ?? ''));
    $row.data('parts', parts);
    const rows = starts.slice(1).map((at, i) => `
        <div class="vc_e_beat">
            <input type="text" class="vc_field vc_e_beat_tag" data-i="${i}" value="${escapeHtml(parts[i])}" placeholder="그대로" title="이 문장 앞에 넣을 태그 (예: sighing, pleading). 비우면 앞 문장의 연기 그대로 이어져요" />
            <span class="vc_e_beat_text">${escapeHtml(text.slice(at, starts[i + 2]).trim())}</span>
        </div>`).join('');
    $box.html(`<div class="vc_hint vc_sub">🎭 문장별 연기 — 문장 앞에 넣을 태그를 바꾸거나 지울 수 있어요. 비우면 앞 문장 그대로 이어져요.</div>${rows}`).show();
}

/** Rebuilds the voice dropdown so the "auto" option shows which voice would be used right now. */
function refreshRowVoiceSelect($row, selected) {
    const line = readEditorRow($row, { ignoreVoice: true });
    const sound = line.type === 'sfx' && !isSfxStop(line);
    // a sound row: "자동" says where the sound will come from, and the list offers making it anew
    const auto = sound && localSfxFor(line) ? '내장·내 소리 파일' : voiceName(pickVoice(line));
    const gen = selected === SFXGEN_VOICE;
    const genOption = sound && (gen || soundPlugin.state === 'ready')
        ? `<option value="${SFXGEN_VOICE}">✨ 일렙으로 생성 (파일 건너뛰기)</option>` : '';
    const html = `<option value="">(자동: ${escapeHtml(auto)})</option>` + genOption + voiceOptionsHtml(gen ? '' : selected).replace('<option value="">(없음)</option>', '');
    const $sel = $row.find('.vc_e_voice').html(html);
    $sel.val(gen && !genOption ? '' : (selected ?? ''));
}

function readEditorRow($row, { ignoreVoice = false } = {}) {
    const line = {
        speaker: String($row.find('.vc_e_speaker').val() ?? '').trim() || 'unknown',
        gender: String($row.find('.vc_e_gender').val() ?? 'u'),
        type: $row.find('.vc_e_type').val() === 'sfxstop' ? 'sfx' : ['thought', 'sfx'].includes($row.find('.vc_e_type').val()) ? $row.find('.vc_e_type').val() : 'speech',
        tag: String($row.find('.vc_e_tag').val() ?? '').replace(/[[\]]/g, '').trim(),
        text: String($row.find('.vc_e_text').val() ?? '').trim(),
    };
    if ($row.find('.vc_e_type').val() === 'sfxstop' && !parseSfx(line.text).stop) line.text = '[stop]';
    if ($row.data('orig')) line.orig = $row.data('orig');
    const cues = $row.data('parts');
    if (Array.isArray(cues) && cues.some(Boolean) && line.type !== 'sfx') line.parts = [...cues];
    const voiceId = ignoreVoice ? '' : String($row.find('.vc_e_voice').val() ?? '');
    if (voiceId) line.voiceId = voiceId;
    if (!ignoreVoice) {
        // keep the saved take only while the line is unchanged
        const audioKey = $row.data('audioKey');
        if (audioKey && $row.data('sig') === lineSignature(line)) line.audioKey = audioKey;
    }
    return line;
}

function readEditor($editor) {
    return $editor.find('.vc_edit_row').toArray()
        .map(el => readEditorRow($(el)))
        .filter(l => l.text);
}

function buildEditor(messageId, script) {
    const s = getSettings();
    const tagsOn = s.useTags && modelInfo(s.model).tags;
    const $editor = $(`
        <div class="vc_editor vc_ui">
            <h3>📜 메시지 #${messageId} 대본</h3>
            <div class="vc_editor_tools"><div class="vc_btn vc_del_scripts" title="이 메시지의 대본을 모든 음성 언어 · 이전 대본까지 한 번에 지워요. 만든 음성 파일은 남아요."><i class="fa-solid fa-trash-can"></i><span>이 메시지 대본 지우기</span></div></div>
            <details class="vc_hint vc_editor_help">
                <summary>고친 줄만 새로 만들고, 안 고친 줄은 저장된 음성을 다시 써요. ⓘ</summary>
                화자·성별·목소리·태그·대사를 고칠 수 있어요.
                <br>🔔 효과음 줄은 쉼표 뒤에 덧붙일 수 있어요: <code>[knock, x3]</code> 세 번 · <code>[thunder, soft]</code> 작게 (<code>loud</code> 크게) · <code>[bed creak, fast]</code> 빠르게 (<code>slow</code> 느리게) · <code>[typing, 4s]</code> 4초 동안 · <code>[rain, ongoing]</code> 다음 메시지까지 깔리는 배경음.
                <br>🔇 반복 끄기 줄에 닿으면 깔려 있던 반복 · 배경 소리가 꺼져요. <code>[stop: rain]</code>처럼 적으면 그 소리만 꺼요.
                <br>📚 메시지를 고치거나 다시 분류하면 예전 대본이 ${SCRIPT_HISTORY_MAX}개까지 남아요. 다른 음성 언어로 만든 대본도 ◀ ▶로 넘겨서 듣거나 받을 수 있어요. 채팅 파일에 같이 저장돼서 파일이 조금 커지고, 오래된 음성은 저장 공간 정리 때 지워질 수 있어요 (⭐ 즐겨찾기는 안 지워져요).
            </details>
            ${tagsOn ? '' : '<div class="vc_hint">⚠️ 지금 모델/설정에서는 태그가 꺼져 있어서 태그 없이 읽어요.</div>'}
            <div class="vc_edit_lines"></div>
            <div class="vc_btn vc_add_line"><i class="fa-solid fa-plus"></i><span>줄 추가</span></div>
        </div>`);
    const $lines = $editor.find('.vc_edit_lines');
    for (const line of script) $lines.append(makeEditorRow(line));
    if (!script.length) $lines.append('<div class="vc_empty">(분류된 대사가 없어요. 직접 추가할 수 있어요)</div>');

    $editor.on('click', '.vc_add_line', () => {
        $lines.find('.vc_empty').remove();
        $lines.append(makeEditorRow({ speaker: '', gender: 'u', type: 'speech', tag: '', text: '' }));
    });
    $editor.on('click', '.vc_e_del', function () {
        $(this).closest('.vc_edit_row').remove();
    });
    $editor.on('click', '.vc_e_block', function () {
        const line = readEditorRow($(this).closest('.vc_edit_row'), { ignoreVoice: true });
        const name = line.type === 'sfx' && !isSfxStop(line) ? sfxWords(parseSfx(line.text).name).join(' ') : '';
        if (!name) { toastr.info('효과음 줄에서만 쓸 수 있어요.', 'MultiCast TTS', { timeOut: 2000 }); return; }
        if (sfxBlocked(line)) { toastr.info(`"${name}"은(는) 이미 차단돼 있어요.`, 'MultiCast TTS', { timeOut: 2000 }); return; }
        const st = getSettings();
        st.sfxBlock = [String(st.sfxBlock ?? '').trim(), name].filter(Boolean).join('\n');
        save();
        $('#voice_cast_sfx_block').val(st.sfxBlock);
        toastr.success(`"${name}" 소리를 차단했어요. 🔔 효과음 탭의 "차단한 소리"에서 풀 수 있어요.`, 'MultiCast TTS');
    });
    $editor.on('click', '.vc_e_up', function () {
        const $row = $(this).closest('.vc_edit_row');
        $row.prev('.vc_edit_row').before($row);
    });
    $editor.on('click', '.vc_e_down', function () {
        const $row = $(this).closest('.vc_edit_row');
        $row.next('.vc_edit_row').after($row);
    });
    const previewRow = async ($row, fresh) => {
        const line = readEditorRow($row);
        if (!line.text) return;
        if (fresh) line._fresh = true;
        await playMessage(null, { script: [line] });
        // the take that just played becomes this line's audio (saved when the script is saved)
        if (line.audioKey) {
            $row.data('audioKey', line.audioKey);
            $row.data('sig', lineSignature(readEditorRow($row, { ignoreVoice: false })));
        }
        updateRowBadge($row);
    };
    $editor.on('click', '.vc_e_play', function () {
        previewRow($(this).closest('.vc_edit_row'), false);
    });
    $editor.on('click', '.vc_e_regen', function () {
        previewRow($(this).closest('.vc_edit_row'), true);
    });
    $editor.on('click', '.vc_e_fav', async function () {
        const $row = $(this).closest('.vc_edit_row');
        const line = readEditorRow($row);
        if (!line.audioKey) {
            toastr.info('먼저 ▶로 들어서 음성을 만들어 주세요.', 'MultiCast TTS', { timeOut: 2000 });
            return;
        }
        const on = !isFav(line.audioKey);
        if (!(await setFav(line.audioKey, on, line))) return;
        noteClipInfo(line.audioKey, line);
        updateRowBadge($row);
        toastr.info(on ? '⭐ 즐겨찾기했어요. 시간이 지나도 안 지워져요.' : '즐겨찾기를 해제했어요.', 'MultiCast TTS', { timeOut: 1500 });
    });
    // ⬇ save just this line's take (the one heard last) as its own file
    $editor.on('click', '.vc_e_dl', async function () {
        const line = readEditorRow($(this).closest('.vc_edit_row'));
        if (!line.audioKey) {
            toastr.info('먼저 ▶로 들어서 음성을 만들어 주세요.', 'MultiCast TTS', { timeOut: 2000 });
            return;
        }
        const url = await getCachedAudio(line.audioKey, { preview: true });
        if (!url) {
            toastr.info('이 기기에는 저장된 음성이 없어요. ▶로 다시 들어주세요.', 'MultiCast TTS');
            return;
        }
        try {
            const blob = await (await fetch(url)).blob();
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            const who = line.type === 'sfx' ? 'SFX' : line.speaker;
            const ext = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm' }[blob.type] ?? 'mp3';
            a.download = `${safeFileName(who)}_${messageId ?? 'line'}_${safeFileName(line.text).slice(0, 20)}.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch (e) {
            console.warn(LOG, e);
            toastr.error('파일을 만들지 못했어요.', 'MultiCast TTS');
        }
    });
    // editing a line means its old take no longer matches → hide the ✓
    $editor.on('input change', '.vc_edit_row input, .vc_edit_row select, .vc_edit_row textarea', function () {
        updateRowBadge($(this).closest('.vc_edit_row'));
    });
    // keep the "auto" voice label in sync when speaker/gender change
    $editor.on('change', '.vc_e_speaker, .vc_e_gender, .vc_e_type, .vc_e_text', function () {
        const $row = $(this).closest('.vc_edit_row');
        refreshRowVoiceSelect($row, String($row.find('.vc_e_voice').val() ?? ''));
    });
    return $editor;
}

const EDITOR_SAVE_ONLY = 1001;  // POPUP_RESULT.CUSTOM1
const EDITOR_RECLASSIFY = 1002; // POPUP_RESULT.CUSTOM2

async function openScriptEditor(messageId) {
    const ctx = SillyTavern.getContext();
    if (!ctx.chat[messageId]) return;
    if (!voiceList.length) await loadVoices(false).catch(() => {});
    await loadIndex();

    let script;
    // a stored script opens at once; if it has to be (re)classified, say so instead of looking frozen
    const slowNote = setTimeout(() => toastr.info('대사 분류 중...', 'MultiCast TTS', { timeOut: 2500 }), 300);
    try {
        script = await getScript(messageId);
    } catch (e) {
        console.error(LOG, e);
        toastr.error(String(e.message ?? e), 'MultiCast TTS');
        script = [];
    } finally {
        clearTimeout(slowNote);
    }

    // loop so "re-classify" can reopen the editor with fresh results
    // eslint-disable-next-line no-constant-condition
    while (true) {
        const current = script;
        const history = getScriptHistory(ctx.chat[messageId]);
        const otherLangs = getOtherLangScripts(ctx.chat[messageId]);
        // pages: 0 = current script, then older versions (newest first), then other voice languages
        const pages = [{ kind: 'current' }, ...history.map((h, i) => ({ kind: 'old', h, i })), ...otherLangs.map(o => ({ kind: 'lang', ...o }))];
        let ver = 0;
        const page = () => pages[ver];
        const pageScript = p => (p.kind === 'current' ? current : p.kind === 'old' ? p.h.script : p.entry.script);
        const snaps = {}; // page index → rows as they were when flipped away
        let popupDlg = null;
        const $editor = buildEditor(messageId, script);
        // another language's script can only be played / downloaded here — not edited, saved or re-classified
        const syncButtons = () => {
            const isLang = page().kind === 'lang';
            $editor.toggleClass('vc_ver_readonly', isLang);
            $editor.find('.vc_e_speaker, .vc_e_gender, .vc_e_type, .vc_e_tag, .vc_e_text, .vc_e_voice').prop('disabled', isLang);
            if (!popupDlg) return;
            const ok = popupDlg.querySelector('.popup-button-ok');
            if (ok) ok.textContent = isLang ? '이 대본 재생' : '저장하고 재생';
            popupDlg.querySelectorAll('.popup-controls .menu_button, .popup-controls .popup-button-custom').forEach((b) => {
                const t = b.textContent || '';
                if (t.includes('저장만') || t.includes('AI로 다시 분류')) b.style.display = isLang ? 'none' : '';
            });
        };
        if (pages.length > 1) {
            const fmt = t => { try { return new Date(t).toLocaleString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
            const $bar = $(`<div class="vc_ver_bar">
                <div class="vc_ver_nav">
                    <div class="vc_btn vc_ver_prev" title="앞 대본"><i class="fa-solid fa-chevron-left"></i></div>
                    <b class="vc_ver_label"></b>
                    <div class="vc_btn vc_ver_next" title="다음 대본"><i class="fa-solid fa-chevron-right"></i></div>
                </div>
                <div class="vc_hint vc_ver_note"></div>
            </div>`);
            const show = () => {
                const p = page();
                script = pageScript(p);
                // flipping back shows the page as it was left (new takes heard there keep their ✓)
                const list = snaps[ver] ?? script;
                const $lines = $editor.find('.vc_edit_lines').empty();
                for (const line of list) $lines.append(makeEditorRow(line));
                $bar.find('.vc_ver_label').text(`📚 ${ver + 1}/${pages.length} · ${p.kind === 'current' ? '지금 대본' : p.kind === 'old' ? '이전 대본' : `🌐 ${p.label}`}`).attr('title', $bar.find('.vc_ver_label').text());
                let note;
                if (p.kind === 'current') {
                    note = `${voiceLangLabel()} · ▶로 ${[history.length ? '이전 대본' : '', otherLangs.length ? '다른 음성 언어 대본' : ''].filter(Boolean).join('이나 ')}을 볼 수 있어요.`;
                } else if (p.kind === 'old') {
                    note = `${fmt(p.h.at)} · '저장하고 재생'이나 '저장만'을 누르면 이 대본으로 되돌려요.`;
                } else {
                    note = `${p.stale ? '메시지를 고치기 전 대본이에요. ' : ''}재생 · 파일로 받기만 돼요. 고치려면 음성 언어를 바꿔서 열어주세요.`;
                }
                $bar.find('.vc_ver_note').text(note);
                $bar.find('.vc_ver_prev').css('opacity', ver === 0 ? 0.3 : '');
                $bar.find('.vc_ver_next').css('opacity', ver === pages.length - 1 ? 0.3 : '');
                syncButtons();
            };
            $bar.on('click', '.vc_ver_prev', () => { if (ver > 0) { snaps[ver] = readEditor($editor); ver--; show(); } });
            $bar.on('click', '.vc_ver_next', () => { if (ver < pages.length - 1) { snaps[ver] = readEditor($editor); ver++; show(); } });
            $editor.find('.vc_edit_lines').before($bar);
            show();
        }
        themeProof($editor[0]);
        const popup = new ctx.Popup($editor, ctx.POPUP_TYPE.TEXT, '', {
            okButton: '저장하고 재생',
            cancelButton: '닫기',
            wide: true,
            allowVerticalScrolling: true,
            leftAlign: true,
            customButtons: [
                {
                    text: '파일로 받기',
                    icon: 'fa-download',
                    action: async () => {
                        const current = readEditor($editor);
                        const isChanged = JSON.stringify(current) !== JSON.stringify(script);
                        const kind = await chooseDownloadKind();
                        if (kind) downloadMessageAudio(messageId, (isChanged || ver > 0) ? current : null, { kind });
                    },
                },
                { text: '저장만', result: EDITOR_SAVE_ONLY, icon: 'fa-floppy-disk' },
                { text: 'AI로 다시 분류', result: EDITOR_RECLASSIFY, icon: 'fa-rotate' },
            ],
        });
        popup.dlg?.classList.add('vc_editor_popup');
        popupDlg = popup.dlg ?? null;
        syncButtons();
        let wiped = false;
        $editor.on('click', '.vc_del_scripts', async () => {
            const ok = await ctx.Popup.show.confirm('MultiCast TTS', '이 메시지의 대본을 전부 지울까요? 모든 음성 언어와 이전 대본까지 지워져요. 만든 음성 파일은 남아요.');
            if (!ok) return;
            await clearMessageScripts(messageId);
            wiped = true;
            popup.completeCancelled?.();
        });
        const result = await popup.show();
        if (wiped) {
            toastr.success('이 메시지 대본을 지웠어요. 다시 들으면 새로 분류해요.', 'MultiCast TTS', { timeOut: 2000 });
            return;
        }
        const edited = readEditor($editor);
        const changed = JSON.stringify(edited) !== JSON.stringify(script);

        // takes made on pages that were flipped away from → keep them with that page's script (same line only)
        let keptElsewhere = false;
        for (const [idx, snap] of Object.entries(snaps)) {
            if (Number(idx) === ver || !pages[idx]) continue;
            const orig = pageScript(pages[idx]);
            if (!Array.isArray(orig) || orig.length !== snap.length) continue;
            snap.forEach((l, i) => {
                const o = orig[i];
                if (l.audioKey && o && o.audioKey !== l.audioKey && lineSignature(l) === lineSignature(o)) {
                    o.audioKey = l.audioKey;
                    keptElsewhere = true;
                }
            });
        }
        if (keptElsewhere) {
            await ctx.saveChat();
            redecorateMessage(messageId);
        }

        // another voice language's script was open → play it as it is (new takes stay with that language); never saved over this one
        if (page().kind === 'lang') {
            const stored = page().entry.script;
            if (stored.length === edited.length && edited.some((l, i) => l.audioKey && l.audioKey !== stored[i]?.audioKey)) {
                edited.forEach((l, i) => { if (l.audioKey && stored[i]) stored[i].audioKey = l.audioKey; });
                await ctx.saveChat();
            }
            if (result === ctx.POPUP_RESULT.AFFIRMATIVE) playMessage(messageId, { script: stored });
            return;
        }

        // an older version was open
        if (ver > 0 && result !== EDITOR_RECLASSIFY) {
            if (result === ctx.POPUP_RESULT.AFFIRMATIVE || result === EDITOR_SAVE_ONLY) {
                await restoreScriptVersion(messageId, page().i, edited);
                redecorateMessage(messageId);
                toastr.success('이전 대본으로 되돌렸어요.', 'MultiCast TTS', { timeOut: 1800 });
                if (result === ctx.POPUP_RESULT.AFFIRMATIVE) playMessage(messageId, {});
            } else if (changed) {
                // only new takes heard on the old version → keep them with that version
                const old = page().h.script;
                if (old.length === edited.length) {
                    edited.forEach((l, i) => { if (l.audioKey && old[i]) old[i].audioKey = l.audioKey; });
                    await ctx.saveChat();
                }
            }
            return;
        }

        if (result === EDITOR_RECLASSIFY) {
            const wasEdited = getStoredEntry(ctx.chat[messageId])?.edited || changed;
            if (wasEdited) {
                const ok = await ctx.Popup.show.confirm('MultiCast TTS', '다시 분류하면 직접 고친 내용이 사라져요. 계속할까요?');
                if (!ok) continue;
            }
            try {
                toastr.info('대사 다시 분류 중...', 'MultiCast TTS', { timeOut: 1500 });
                script = await getScript(messageId, { force: true });
            } catch (e) {
                toastr.error(String(e.message ?? e), 'MultiCast TTS');
            }
            continue;
        }

        // only new voice takes (lines heard in the editor), nothing else edited → keep those takes, even on 닫기
        const withoutAudio = arr => JSON.stringify(arr.map(({ audioKey, ...rest }) => rest));
        if (changed && withoutAudio(edited) === withoutAudio(script)) {
            const stored = getStoredEntry(ctx.chat[messageId])?.script;
            if (Array.isArray(stored) && stored.length === edited.length) {
                edited.forEach((l, i) => { if (l.audioKey) stored[i].audioKey = l.audioKey; });
                await ctx.saveChat();
                redecorateMessage(messageId);
                script = stored;
            }
            if (result === ctx.POPUP_RESULT.AFFIRMATIVE) playMessage(messageId, {});
            return;
        }

        if (result === ctx.POPUP_RESULT.AFFIRMATIVE || result === EDITOR_SAVE_ONLY) {
            if (changed) {
                await saveEditedScript(messageId, edited);
                redecorateMessage(messageId);
                toastr.success('대본을 저장했어요.', 'MultiCast TTS', { timeOut: 1500 });
            }
            if (result === ctx.POPUP_RESULT.AFFIRMATIVE) {
                // unchanged → play the stored script itself so new takes get pinned to it
                playMessage(messageId, changed ? { script: edited } : {});
            }
        }
        return;
    }
}

// ---------------------------------------------------------------------------
// Settings export / import
// ---------------------------------------------------------------------------

function exportSettings() {
    const data = {
        app: 'voice_cast',
        format: 1,
        exportedAt: new Date().toISOString(),
        settings: structuredClone(getSettings()),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `voice-cast-settings-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toastr.success('설정을 파일로 저장했어요.', 'MultiCast TTS');
}

async function importSettings(file) {
    const ctx = SillyTavern.getContext();
    let data;
    try {
        data = JSON.parse(await file.text());
    } catch {
        toastr.error('설정 파일을 읽지 못했어요.', 'MultiCast TTS');
        return;
    }
    const incoming = data?.app === 'voice_cast' ? data.settings : null;
    if (!incoming || typeof incoming !== 'object') {
        toastr.error('MultiCast TTS 설정 파일이 아니에요.', 'MultiCast TTS');
        return;
    }
    const ok = await ctx.Popup.show.confirm('MultiCast TTS', '지금 설정을 이 파일의 설정으로 바꿀까요? (저장된 음성과 대본은 그대로예요)');
    if (!ok) return;

    const s = getSettings();
    for (const key of Object.keys(defaultSettings)) {
        if (Object.hasOwn(incoming, key)) s[key] = structuredClone(incoming[key]);
    }
    // connection profiles are per-install: keep the imported one only if it exists here
    const profiles = ctx.extensionSettings?.connectionManager?.profiles ?? [];
    if (s.profileId && !profiles.some(pr => pr.id === s.profileId)) s.profileId = '';
    getSettings(); // re-validate shapes
    save();
    syncListeningUI();
    renderCustomSfxList();
    renderVoiceSelects();
    toastr.success('설정을 가져왔어요. 새로고침하면 모든 칸에 반영돼요.', 'MultiCast TTS');
}

// ---------------------------------------------------------------------------
// Voice language quick switch (wand menu + slash command)
// ---------------------------------------------------------------------------

/** Keep the 번역할 언어 dropdown in step when the language is changed elsewhere (slash command). */
function syncTranslateUI() {
    const v = String(getSettings().translateTo || '').trim();
    const preset = $('#voice_cast_translate_pick option').filter(function () { return this.value.toLowerCase() === v.toLowerCase(); }).val();
    $('#voice_cast_translate_pick').val(preset ?? '__custom__');
    $('#voice_cast_translate_to').val(v).toggle(!preset);
}

function setVoiceLang(mode) {
    const s = getSettings();
    s.voiceLang = mode;
    save();
    $('#voice_cast_voice_lang').val(mode);
    $('#voice_cast_translate_block').toggle(mode === 'translate');
    updateWandItem();
    refreshLineButtons({ rebuild: true });
    markAllScriptButtons(); // each voice language has its own script
    toastr.info(`음성 언어: ${voiceLangLabel()}`, 'MultiCast TTS', { timeOut: 1500 });
}

function cycleVoiceLang() {
    const order = ['display', 'original', 'translate'];
    const cur = order.indexOf(getSettings().voiceLang);
    setVoiceLang(order[(cur + 1) % order.length]);
}

function setSfx(on) {
    getSettings().sfxEnabled = !!on;
    save();
    updateInlinePrompt();
    $('#voice_cast_sfx').prop('checked', !!on);
    updateWandItem();
    if (on && !modelInfo(getSettings().model).tags) {
        toastr.warning('지금 모델은 [태그]를 몰라서 효과음이 안 나와요. Eleven v3나 v4를 골라주세요.', 'MultiCast TTS');
    } else {
        toastr.info(`효과음 ${on ? '켬' : '끔'}`, 'MultiCast TTS', { timeOut: 1500 });
    }
}

function updateWandItem() {
    $('#voice_cast_wand_label').text(`MultiCast TTS: ${voiceLangLabel()}`);
    $('#voice_cast_wand_sfx_label').text(`MultiCast TTS: 효과음 ${getSettings().sfxEnabled ? '켜짐' : '꺼짐'}`);
}

function addWandItem() {
    if ($('#voice_cast_wand').length) return;
    const $menu = $('#extensionsMenu');
    if (!$menu.length) return;
    // one entry only — it opens the settings window; the quick toggles sit in a strip at its top
    const $item = $(`
        <div id="voice_cast_wand" class="list-group-item flex-container flexGap5" title="MultiCast TTS 빠른 메뉴 (음성 언어 · 기다림 없이 바로 듣기 · 효과음 · 저장된 음성)">
            <div class="extensionsMenuExtensionButton fa-solid fa-headphones"></div>
            <span>MultiCast TTS</span>
        </div>`);
    $item.attr('title', 'MultiCast TTS 설정 열기').on('click', () => openSettingsWindow());
    $menu.append($item);
    updateSoloUI();
    updateInlinePrompt();
}

function setInlineTags(on) {
    getSettings().inlineTags = !!on;
    save();
    $('#voice_cast_inline').prop('checked', !!on);
    setTimeout(syncSettingsDecor, 0);
    updateInlinePrompt();
    toastr.info(on ? '🚀 기다림 없이 바로 듣기 켬 (새로 받는 답변부터)' : '🚀 기다림 없이 바로 듣기 끔', 'MultiCast TTS', { timeOut: 1800 });
}

// --- 🎤 노래 공장 -----------------------------------------------------------------
// A song is made by the music model (or brought in as a file), split into vocals and backing, the vocals are re-sung
// in a chosen voice by a singing voice conversion service, and the result is laid back over the backing. Each step
// keeps what it made, so a later step that fails can be tried again without paying for the earlier ones.
const SONG_LENGTHS = [30, 60, 120];
const SONG_SOURCES = ['make', 'song', 'parts'];
const SONG_PITCHES = [[-24, '두 옥타브 아래'], [-12, '한 옥타브 아래'], [0, '그대로'], [12, '한 옥타브 위'], [24, '두 옥타브 위']];
const SONG_CREDITS_PER_SECOND = 22.5; // the song (15 a second) plus splitting it in two (half of that)
// what the server plugin accepts, checked here first so a large file is not sent for nothing
const SONG_SEND_MAX_MB = { song: 30, vocal: 40, sample: 10 };
// what may be picked: a song or a video is cut down in the browser first, so it may be far larger than what is sent
const SONG_FILE_MAX_MB = { songFile: 300, vocalFile: 300, backingFile: 300, sampleFile: 10 };
const SONG_CUTS = [30, 60, 120, 0]; // seconds taken from a file that was brought in (0 = all of it)
// read aloud once per voice as the sample of that voice (about 20 seconds); kept in the saved audio afterwards.
// The wording moves up and down and holds its vowels, so the sample shows more of the voice than a flat reading would.
const SONG_SAMPLES = {
    ko: '와아, 정말이야? 그게 진짜라고? 아니, 잠깐만. 다시 한 번 천천히 말해 줘. 음… 그렇구나. 솔직히 조금 놀랐어. 그래도 괜찮아, 걱정하지 마. 우리 같이 해 보자! 분명히 잘 될 거야. 자, 이제 가 볼까? 하나, 둘, 셋!',
    en: 'Whoa, really? Is that actually true? No, wait. Say that again, slowly. Hmm… I see. Honestly, I am a little surprised. But it is all right, do not worry. Let us do it together! I am sure it will go well. So, shall we go? One, two, three!',
    ja: 'ええっ、本当に？それ、本当なの？いや、ちょっと待って。もう一度、ゆっくり言ってくれる？うーん…なるほどね。正直、少し驚いたよ。でも大丈夫、心配しないで。一緒にやってみよう！きっとうまくいくよ。さあ、行こうか。いち、にの、さん！',
};
const SONG_SAMPLE_STABILITY = 0.35; // a little looser than usual, for more movement in the voice
const SONG_SAMPLE_SECONDS = 25; // the conversion service listens to this much of a sample and no more
const SONG_STEPS = 50; // more steps: a cleaner voice, a longer wait
const SONG_KEEP_MAX = 30;
const SONG_RANGES = {
    m: { low: 'deep low baritone male vocal, low register', mid: 'male lead vocal, mid register', high: 'high tenor male vocal' },
    f: { low: 'low alto female vocal, low register', mid: 'female lead vocal, mid register', high: 'high soprano female vocal' },
};
const song = {
    busy: false, music: null, musicSig: '', vocals: null, backing: null, sung: null, sungSig: '', mix: null, url: '', spent: 0, keepId: '',
    songFile: null, vocalFile: null, backingFile: null, sampleFile: null, // files picked by the user (gone when the page is reloaded)
};

function songSettings() {
    const s = getSettings();
    if (!s.song || typeof s.song !== 'object') s.song = {};
    const o = s.song;
    if (!SONG_SOURCES.includes(o.source)) o.source = 'make';
    if (typeof o.prompt !== 'string') o.prompt = '';
    if (typeof o.lyrics !== 'string') o.lyrics = '';
    if (!SONG_LENGTHS.includes(Number(o.secs))) o.secs = 30;
    if (typeof o.voice !== 'string') o.voice = '';
    if (o.gender !== 'm' && o.gender !== 'f') o.gender = 'f';
    if (!['low', 'mid', 'high'].includes(o.range)) o.range = 'low';
    if (!SONG_PITCHES.some(p => p[0] === Number(o.pitch))) o.pitch = 0;
    if (o.sample !== 'file') o.sample = 'auto';
    if (!Object.hasOwn(SONG_SAMPLES, o.lang)) o.lang = 'ko';
    if (typeof o.space !== 'string') o.space = '';
    if (!(Number(o.vocal) >= 0.4 && Number(o.vocal) <= 2)) o.vocal = 1;
    if (!(Number(o.reverb) >= 0 && Number(o.reverb) <= 1)) o.reverb = 0.3;
    if (typeof o.polish !== 'boolean') o.polish = true;
    if (!SONG_CUTS.includes(Number(o.cutLen))) o.cutLen = 30;
    if (!(Number(o.cutStart) >= 0)) o.cutStart = 0;
    if (typeof o.double !== 'boolean') o.double = false;
    return o;
}

/** The voice menu of this tab; filled again whenever the voice list arrives or changes. */
function songFillVoices() {
    $('#voice_cast_song_voice').html(voiceOptionsHtml(songSettings().voice).replace('(없음)', '(목소리를 골라 주세요)'));
}

function songPluginReady() {
    return soundPlugin.state === 'ready' && soundPlugin.key && soundPlugin.features.includes('stems') && soundPlugin.features.includes('sing');
}

function songStatus(text) {
    $('#voice_cast_song_status').text(text ?? '');
}

const songFileId = (f) => (f ? `${f.name}:${f.size}:${f.lastModified ?? 0}` : '');

/** What the song in hand was made from; a different answer means the earlier steps have to run again. */
function songMusicSig(o) {
    if (o.source === 'song') return `song|${songFileId(song.songFile)}|${o.cutStart}|${o.cutLen}`;
    if (o.source === 'parts') return `parts|${songFileId(song.vocalFile)}|${songFileId(song.backingFile)}|${o.cutStart}|${o.cutLen}`;
    return ['make', o.prompt.trim(), o.lyrics.trim(), o.secs, o.gender, o.range].join('|');
}

/** Why the song cannot be started yet ('' when it can). */
function songMissing(o) {
    if (o.source === 'make' && !o.prompt.trim()) return '어떤 노래인지 영어로 적어 주세요.';
    if (o.source === 'song' && !song.songFile) return '노래 파일을 골라 주세요.';
    if (o.source === 'parts' && (!song.vocalFile || !song.backingFile)) return '보컬 파일과 반주 파일을 둘 다 골라 주세요.';
    if (o.sample === 'file' && !song.sampleFile) return '샘플 파일을 골라 주세요.';
    if (o.sample !== 'file' && !o.voice) return '목소리를 골라 주세요.';
    return '';
}

function songSync() {
    if (!$('#voice_cast_song_form').length) return;
    const o = songSettings();
    const ready = songPluginReady();
    const need = !ready
        ? (soundPlugin.state === 'ready' && soundPlugin.key
            ? `지금 켜져 있는 서버 플러그인(v${soundPlugin.version})은 노래 공장을 아직 못 돌려요. 플러그인을 1.2.0 이상으로 업데이트하고 실리태번 서버를 껐다 켠 뒤, 연결 확인을 눌러 주세요.`
            : soundPlugin.state === 'ready'
                ? '실리태번에 저장된 ElevenLabs 키가 없어요. 🔑 시작하기에서 키를 넣어 주세요.'
                : 'MultiCast Sound 서버 플러그인(1.2.0 이상)이 필요해요. 깔았다면 연결 확인을 눌러 주세요.')
        : !soundPlugin.hf
            ? '✅ 키 없이 맛보기로 쓸 수 있어요 (하루 1~2곡쯤, 줄이 길 수 있어요). 무료 Hugging Face 키(Access Token, Read)를 넣으면 더 많이, 더 빨리 돼요.'
            : '✅ 준비됐어요.';
    $('#voice_cast_song_need').text(need);
    $('#voice_cast_song_form').toggleClass('vc_disabled_block', !ready);
    $('#voice_cast_song_src_make').toggle(o.source === 'make');
    $('#voice_cast_song_src_song').toggle(o.source === 'song');
    $('#voice_cast_song_src_parts').toggle(o.source === 'parts');
    $('#voice_cast_song_src_hint').text(o.source === 'song'
        ? '보컬이 들어 있는 노래 파일이나 영상 파일을 골라요. 아래에서 쓸 부분만 잘라 낼 수 있어요. 사용 권한이 있는 노래만 써 주세요.'
        : o.source === 'parts'
            ? '이미 나눠 둔 보컬과 반주를 골라요. 둘의 길이와 시작점이 같아야 박자가 맞아요. 사용 권한이 있는 노래만 써 주세요.'
            : '');
    $('#voice_cast_song_cut').toggle(o.source !== 'make');
    const heard = o.source === 'song' ? song.songFile : o.source === 'parts' ? song.vocalFile : null;
    const player = $('#voice_cast_song_preview')[0];
    if (player && player._vcFile !== heard) { // only when the file changes, so listening is not interrupted
        if (player._vcUrl) URL.revokeObjectURL(player._vcUrl);
        player._vcFile = heard;
        player._vcUrl = heard ? URL.createObjectURL(heard) : '';
        if (heard) player.src = player._vcUrl; else player.removeAttribute('src');
        player.load();
    }
    if (player) player.hidden = !heard;
    $('#voice_cast_song_lang_row').toggle(o.sample !== 'file');
    $('#voice_cast_song_file_row').toggle(o.sample === 'file');
    $('.vc_song_pick_name').each(function () { $(this).text(song[this.dataset.slot]?.name ?? ''); });
    const have = (!!song.music || (!!song.vocals && !!song.backing)) && song.musicSig === songMusicSig(o);
    $('#voice_cast_song_cost').text(o.source === 'parts'
        ? '이 방법은 ElevenLabs 크레딧을 쓰지 않아요 (목소리 샘플을 자동으로 만들 때만 조금 써요).'
        : have
            ? '이 노래는 이미 준비해 뒀어요. 목소리 · 음높이만 바꿔서 다시 만들면 ElevenLabs 크레딧을 더 쓰지 않아요.'
            : o.source === 'song'
                ? (o.cutLen ? `보컬과 반주를 나눌 때 ElevenLabs 크레딧을 약 ${Math.round(o.cutLen * 7.5).toLocaleString()} 써요.` : '보컬과 반주를 나눌 때 ElevenLabs 크레딧을 써요 (길이에 따라, 30초에 약 225).')
                : `만들면 ElevenLabs 크레딧을 약 ${Math.round(o.secs * SONG_CREDITS_PER_SECOND).toLocaleString()} 써요 (노래 + 보컬 분리)${o.sample === 'auto' ? ', 목소리 샘플은 목소리마다 처음 한 번만 조금 더 들어요' : ''}.`);
    $('#voice_cast_song_new').toggle(o.source === 'make').toggleClass('vc_disabled', !song.music);
}

/** What the music model is asked for: the mood, who sings, and the lyrics when there are any. */
function songMusicPrompt(o) {
    const who = SONG_RANGES[o.gender]?.[o.range] ?? SONG_RANGES.f.low;
    const lyrics = o.lyrics.trim();
    // one plain voice with nothing sung behind it is what the conversion follows best
    return `${o.prompt.trim()}, ${who}, solo lead vocal only, no backing vocals, no harmonies, narrow vocal range, plain intimate singing, clear dry vocal${lyrics ? `\nLyrics:\n${lyrics}` : ''}`;
}

function songBlobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
        reader.onerror = () => reject(new Error('파일을 읽지 못했어요.'));
        reader.readAsDataURL(blob);
    });
}

function songBase64ToBlob(text, type) {
    const bin = atob(String(text ?? ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
}

async function songPost(route, body, what) {
    const { getRequestHeaders } = SillyTavern.getContext();
    const response = await fetch(`${SOUND_PLUGIN}${route}`, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(body) });
    if (response.ok) return response;
    let info = {};
    try { info = await response.json(); } catch { /* not JSON */ }
    const detail = String(info?.error ?? '').slice(0, 200);
    const hint = response.status === 404 ? ' MultiCast Sound 플러그인을 1.2.0 이상으로 업데이트해 주세요.'
        : info?.quota ? (soundPlugin.hf
            ? ' Hugging Face의 오늘 사용량을 다 썼어요. 준비해 둔 노래는 남아 있으니, 내일 만들기를 다시 누르면 여기서부터 이어서 해요.'
            : ' 키 없이 쓸 수 있는 오늘 몫을 다 썼어요. 무료 Hugging Face 키를 넣고 만들기를 다시 누르면 여기서부터 이어서 해요.')
        : response.status === 429 ? ' 다른 곡을 만드는 중이에요. 끝난 뒤에 다시 눌러 주세요.'
        // without a key the service often turns a request away without saying why
        : route === '/sing' && !soundPlugin.hf ? ' 키 없이 쓸 수 있는 오늘 몫이 끝났을 수 있어요. 무료 Hugging Face 키를 넣고 만들기를 다시 누르면 여기서부터 이어서 해요.'
        : response.status === 401 || response.status === 403 ? ' 키를 확인해 주세요.'
        : response.status === 402 ? ' 크레딧이 모자라거나 요금제에서 안 되는 기능이에요.'
        : response.status === 413 ? ' 파일이 너무 커요. 더 짧거나 작은 파일로 해 보세요.'
        : response.status === 504 ? ' 너무 오래 걸렸어요. 더 짧은 곡으로 해 보세요.'
        : info?.suggestion ? ` 이렇게 바꿔 보세요: ${String(info.suggestion).slice(0, 300)}`
        : '';
    throw new Error(`${what} 실패 (HTTP ${response.status}).${detail ? ` ${detail}` : ''}${hint}`);
}

/** The sample of the chosen voice: the user's own file, or a short passage read by that voice. */
async function songSample(o) {
    if (o.sample === 'file') {
        if (!song.sampleFile) throw new Error('샘플 파일을 골라 주세요.');
        return songTighten(song.sampleFile);
    }
    if (!o.voice) throw new Error('목소리를 골라 주세요.');
    const made = await synthesize(SONG_SAMPLES[o.lang] ?? SONG_SAMPLES.ko, o.voice, { stability: SONG_SAMPLE_STABILITY });
    if (!made?.url) throw new Error('목소리 샘플을 만들지 못했어요.');
    return songTighten(await (await fetch(made.url)).blob());
}

/**
 * A voice sample with its pauses closed up and cut to what the conversion service listens to, so those seconds
 * are filled with voice. Returned as it was when it cannot be read or nearly nothing would be left.
 */
async function songTighten(blob) {
    try {
        const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
        const SR = 44100;
        const audio = await new OAC(1, 1, SR).decodeAudioData(await blob.arrayBuffer());
        const n = audio.length;
        const mono = new Float32Array(n);
        for (let c = 0; c < audio.numberOfChannels; c++) {
            const d = audio.getChannelData(c);
            for (let i = 0; i < n; i++) mono[i] += d[i] / audio.numberOfChannels;
        }
        const FRAME = Math.floor(SR * 0.02);
        const frames = Math.floor(n / FRAME);
        const loud = new Float32Array(frames);
        let top = 0;
        for (let f = 0; f < frames; f++) {
            let sum = 0;
            for (let i = f * FRAME; i < (f + 1) * FRAME; i++) sum += mono[i] * mono[i];
            loud[f] = Math.sqrt(sum / FRAME);
            if (loud[f] > top) top = loud[f];
        }
        const floor = Math.max(0.003, top * 0.04);
        const KEEP = 6; // frames of each pause that stay (0.12 s): enough to still sound like speech
        const limit = SONG_SAMPLE_SECONDS * SR;
        const out = new Float32Array(Math.min(n, limit));
        let at = 0;
        let quiet = 0;
        for (let f = 0; f < frames && at + FRAME <= out.length; f++) {
            quiet = loud[f] < floor ? quiet + 1 : 0;
            if (quiet > KEEP) continue;
            out.set(mono.subarray(f * FRAME, (f + 1) * FRAME), at);
            at += FRAME;
        }
        if (at < SR * 3) return blob;
        return encodeWavMono(out.subarray(0, at), SR);
    } catch (e) {
        console.warn(LOG, 'voice sample used as it is', e);
        return blob;
    }
}

// --- kept between visits: the songs that were finished, and the one being worked on ---
let songDb = null;

function songStore() {
    if (songDb) return songDb;
    const lf = SillyTavern.libs?.localforage ?? globalThis.localforage;
    if (!lf) return null;
    songDb = lf.createInstance({ name: 'SillyTavern_VoiceCast_Songs', storeName: 'songs' });
    return songDb;
}

const SONG_WIP_PARTS = ['music', 'vocals', 'backing', 'sung'];
const SONG_WIP_MAX_MB = 60; // a larger piece is simply not kept (the step runs again after a reload)

/** Remember where the song being worked on has got to, so a reload does not cost the credits again. */
async function songWipSave(...parts) {
    try {
        const st = songStore();
        if (!st) return;
        for (const part of parts) {
            const blob = song[part];
            if (blob && blob.size <= SONG_WIP_MAX_MB * 1024 * 1024) await st.setItem(`wip:${part}`, blob);
            else await st.removeItem(`wip:${part}`);
        }
        songSettings().wip = { musicSig: song.musicSig, sungSig: song.sungSig, spent: song.spent, keepId: song.keepId };
        save();
    } catch (e) {
        console.warn(LOG, 'song in progress not kept', e);
    }
}

async function songWipLoad() {
    try {
        const o = songSettings();
        const st = songStore();
        if (!st || !o.wip || song.busy) return;
        for (const part of SONG_WIP_PARTS) {
            const blob = await st.getItem(`wip:${part}`);
            song[part] = blob instanceof Blob ? blob : null;
        }
        if (!song.music && !(song.vocals && song.backing)) return;
        Object.assign(song, {
            musicSig: String(o.wip.musicSig ?? ''),
            sungSig: song.sung ? String(o.wip.sungSig ?? '') : '',
            spent: Number(o.wip.spent) || 0,
            keepId: String(o.wip.keepId ?? ''),
        });
        songSync();
        if (song.sung && song.backing) await songShow(o, { keep: false });
    } catch (e) {
        console.warn(LOG, 'song in progress not restored', e);
    }
}

/** A name for the list: what the song is, and whose voice sings it. */
function songKeepName(o) {
    const voice = o.sample === 'file' ? String(song.sampleFile?.name ?? '').replace(/\.[^.]+$/, '') : (voiceList.find(v => v.id === o.voice)?.name ?? '');
    return `${songTitle(o).slice(0, 40)}${voice ? ` · ${voice.slice(0, 24)}` : ''}`;
}

/** Put the finished song into "만든 노래" (or replace it there, when only the mix was changed). */
async function songKeepSave(o) {
    try {
        const st = songStore();
        if (!st || !song.mix) return;
        const s = getSettings();
        if (!Array.isArray(s.songs)) s.songs = [];
        if (!song.keepId || !s.songs.some(x => x.id === song.keepId)) {
            song.keepId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
            s.songs.unshift({ id: song.keepId, name: songKeepName(o), at: Date.now() });
            for (const old of s.songs.splice(SONG_KEEP_MAX)) await st.removeItem(`kept:${old.id}`);
        }
        await st.setItem(`kept:${song.keepId}`, song.mix);
        if (o.wip) o.wip.keepId = song.keepId;
        save();
        renderSongKept();
    } catch (e) {
        console.warn(LOG, 'finished song not kept', e);
        songStatus('⚠️ 완성된 곡을 자동으로 보관하지 못했어요. "파일로 받기"로 저장해 주세요.');
    }
}

function renderSongKept() {
    const $list = $('#voice_cast_song_kept');
    if (!$list.length) return;
    const list = Array.isArray(getSettings().songs) ? getSettings().songs : [];
    if (!list.length) { $list.html('<div class="vc_hint vc_sub">아직 만든 노래가 없어요.</div>'); return; }
    $list.html(list.map(x => `
        <div class="vc_song_kept_row" data-id="${escapeHtml(x.id)}">
            <span class="vc_song_kept_name" title="${escapeHtml(x.name)}">${escapeHtml(x.name)}<small> · ${escapeHtml(new Date(Number(x.at) || 0).toLocaleDateString())}</small></span>
            <div class="vc_btn vc_song_kept_play" role="button" tabindex="0" title="듣기"><i class="fa-solid fa-play"></i></div>
            <div class="vc_btn vc_song_kept_dl" role="button" tabindex="0" title="파일로 받기"><i class="fa-solid fa-download"></i></div>
            <div class="vc_btn vc_song_kept_del" role="button" tabindex="0" title="지우기"><i class="fa-solid fa-trash-can"></i></div>
        </div>`).join(''));
}

const songClock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** "1:23", "83" or "1:02:03" → seconds (anything else → 0). */
function songSeconds(text) {
    const parts = String(text ?? '').trim().split(':').map(p => Number(p.trim()));
    if (!parts.length || parts.length > 3 || parts.some(p => !Number.isFinite(p) || p < 0)) return 0;
    return Math.floor(parts.reduce((total, p) => total * 60 + p, 0));
}

/**
 * The part of a brought-in file that is used. An audio file used whole goes on as it is; anything cut, and any
 * video, is decoded here and handed on as a WAV of just that part — so a long video never has to be uploaded.
 */
async function songCut(file, o) {
    const video = /^video\//i.test(file.type) || /\.(mp4|mkv|mov|webm|avi|m4v)$/i.test(file.name);
    if (!o.cutLen && !o.cutStart && !video) return file;
    const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!OAC) throw new Error('이 브라우저에서는 파일을 자를 수 없어요.');
    const SR = 44100;
    let audio;
    try {
        audio = await new OAC(2, 1, SR).decodeAudioData(await file.arrayBuffer());
    } catch {
        throw new Error(`${file.name}: 이 파일의 소리를 읽지 못했어요. mp3 · wav · m4a · mp4 파일로 해 보세요.`);
    }
    const from = Math.round(Number(o.cutStart) * SR);
    if (from >= audio.length - SR) throw new Error(`${file.name}: 시작점(${songClock(o.cutStart)})이 파일 길이(${songClock(audio.duration)})를 넘어요.`);
    const to = o.cutLen ? Math.min(audio.length, from + o.cutLen * SR) : audio.length;
    const fade = Math.min(Math.floor(SR * 0.01), Math.floor((to - from) / 2));
    const channels = [];
    for (let c = 0; c < Math.min(2, audio.numberOfChannels); c++) {
        const part = audio.getChannelData(c).slice(from, to);
        for (let i = 0; i < fade; i++) { // no click where the cut falls
            part[i] *= i / fade;
            part[part.length - 1 - i] *= i / fade;
        }
        channels.push(part);
    }
    return encodeWav(channels, SR);
}

function songRms(buf) {
    const data = buf.getChannelData(0);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) { // every fourth sample is plenty for a loudness estimate
        const x = data[i];
        if (Math.abs(x) > 0.003) { sum += x * x; n++; } // silence is left out, so a sparse vocal is not judged quiet
    }
    return n ? Math.sqrt(sum / n) : 0;
}

/**
 * The converted voice, tidied before it is mixed: rumble cut, the harsh band eased, hard "s" sounds held down,
 * and loud and quiet passages brought closer together. The level work is done on the samples here rather than
 * with the browser's compressor, whose make-up gain and delay differ from one browser to the next.
 * Returns a mono buffer of the same length; nothing is shifted in time.
 */
async function songPolish(voice, OAC, SR) {
    const n = voice.length;
    const render = async (input, build) => {
        const ctx = new OAC(1, n, SR);
        const src = ctx.createBufferSource();
        if (input instanceof Float32Array) {
            src.buffer = ctx.createBuffer(1, n, SR);
            src.buffer.copyToChannel(input, 0);
        } else {
            src.buffer = input;
        }
        build(ctx, src).connect(ctx.destination);
        src.start(0);
        return (await ctx.startRendering()).getChannelData(0);
    };
    const filter = (ctx, type, freq, q, gain) => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        if (q !== undefined) f.Q.value = q;
        if (gain !== undefined) f.gain.value = gain;
        return f;
    };
    const FLAT = -3.01; // for these two filter types the browser reads Q in decibels; this value gives no bump at the corner
    const tone = (ctx, src) => src.connect(filter(ctx, 'highpass', 90, FLAT)).connect(filter(ctx, 'peaking', 4000, 1.4, -2.5));
    const full = await render(voice, tone);
    // what lies above 5.5 kHz, where "s" sounds live. It is filtered once forwards and once backwards, which leaves it
    // exactly in step with the full signal — so "full minus top" really is everything below, and the two add back up
    const split = (ctx, src) => src.connect(filter(ctx, 'highpass', 5500, FLAT));
    const top = (await render((await render(full, split)).slice().reverse(), split)).slice().reverse();

    let sum = 0;
    let count = 0;
    for (let i = 0; i < n; i += 4) { const x = full[i]; if (Math.abs(x) > 0.003) { sum += x * x; count++; } }
    const rms = count ? Math.sqrt(sum / count) : 0;
    if (!(rms > 0)) return voice;
    const db = (x) => 20 * Math.log10(x + 1e-9);
    const coef = (seconds) => Math.exp(-1 / (seconds * SR));
    const out = new Float32Array(n);

    // 1) de-esser: the top is turned down only while it is loud compared with the voice as a whole
    const sThreshold = db(rms) - 9;
    const sAtk = coef(0.001);
    const sRel = coef(0.06);
    let env = 0;
    for (let i = 0; i < n; i++) {
        const a = Math.abs(top[i]);
        env = a > env ? sAtk * env + (1 - sAtk) * a : sRel * env + (1 - sRel) * a;
        const over = db(env) - sThreshold;
        const cut = over > 0 ? Math.min(10, over * 0.75) : 0; // 4:1, at most 10 dB
        out[i] = (full[i] - top[i]) + top[i] * Math.pow(10, -cut / 20);
    }

    // 2) leveller: passages louder than the voice's usual level are eased down (3:1, soft knee)
    const cThreshold = db(rms) + 1;
    const KNEE = 8;
    const cAtk = coef(0.008);
    const cRel = coef(0.2);
    env = 0;
    for (let i = 0; i < n; i++) {
        const a = Math.abs(out[i]);
        env = a > env ? cAtk * env + (1 - cAtk) * a : cRel * env + (1 - cRel) * a;
        const over = db(env) - cThreshold;
        let cut = 0;
        if (over > KNEE / 2) cut = over * (2 / 3);
        else if (over > -KNEE / 2) cut = ((over + KNEE / 2) ** 2 / (2 * KNEE)) * (2 / 3);
        out[i] *= Math.pow(10, -Math.min(12, cut) / 20);
    }

    const ctx = new OAC(1, n, SR);
    const buffer = ctx.createBuffer(1, n, SR);
    buffer.copyToChannel(out, 0);
    return buffer;
}

/** The sung vocal over the backing: levels matched, a little room on the voice. Returns a WAV. */
async function songMix(o) {
    const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!OAC) throw new Error('이 브라우저에서는 노래를 합칠 수 없어요.');
    const SR = 44100;
    const decoder = new OAC(2, 1, SR);
    let voice = await decoder.decodeAudioData(await song.sung.arrayBuffer());
    const backing = await decoder.decodeAudioData(await song.backing.arrayBuffer());
    if (o.polish) {
        try { voice = await songPolish(voice, OAC, SR); } catch (e) { console.warn(LOG, 'voice left as it is', e); }
    }
    const seconds = Math.max(voice.duration, backing.duration) + 1.5; // room for the tail of the reverb
    const ctx = new OAC(2, Math.ceil(seconds * SR), SR);

    const vRms = songRms(voice);
    const bRms = songRms(backing);
    // the voice sits a little above the backing; the slider moves it from there
    const voiceGain = Math.min(8, Math.max(0.1, (vRms > 0 && bRms > 0 ? (bRms * 1.3) / vRms : 1) * Number(o.vocal)));

    const b = ctx.createBufferSource();
    b.buffer = backing;
    b.connect(ctx.destination);
    b.start(0);

    const v = ctx.createBufferSource();
    v.buffer = voice;
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 90;
    const dry = ctx.createGain();
    dry.gain.value = voiceGain;
    v.connect(low).connect(dry).connect(ctx.destination);

    if (o.double && typeof ctx.createStereoPanner === 'function') {
        // a thin copy on each side, a moment late and drifting slightly, the way a second take would
        for (const [wait, rate, pan] of [[0.019, 0.31, -0.75], [0.027, 0.23, 0.75]]) {
            const late = ctx.createDelay(0.1);
            late.delayTime.value = wait;
            const drift = ctx.createOscillator();
            drift.frequency.value = rate;
            const depth = ctx.createGain();
            depth.gain.value = 0.0015;
            drift.connect(depth).connect(late.delayTime);
            drift.start(0);
            const side = ctx.createStereoPanner();
            side.pan.value = pan;
            const thin = ctx.createGain();
            thin.gain.value = voiceGain * 0.32;
            low.connect(late).connect(side).connect(thin).connect(ctx.destination);
        }
    }

    const amount = Number(o.reverb);
    if (amount > 0) {
        const len = Math.floor(SR * 1.3);
        const impulse = ctx.createBuffer(2, len, SR);
        let seed = 20240917;
        const noise = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; }; // same room every time
        for (let c = 0; c < 2; c++) {
            const d = impulse.getChannelData(c);
            for (let i = 0; i < len; i++) d[i] = noise() * Math.pow(1 - i / len, 3.2);
        }
        const room = ctx.createConvolver();
        room.buffer = impulse;
        const thin = ctx.createBiquadFilter();
        thin.type = 'highpass';
        thin.frequency.value = 280;
        const dull = ctx.createBiquadFilter();
        dull.type = 'lowpass';
        dull.frequency.value = 6000;
        const wet = ctx.createGain();
        wet.gain.value = voiceGain * amount * 0.55;
        low.connect(thin).connect(dull).connect(room).connect(wet).connect(ctx.destination);
    }
    v.start(0);
    const out = await ctx.startRendering();
    return encodeWav([out.getChannelData(0), out.getChannelData(1)], SR);
}

async function songShow(o, { keep = true } = {}) {
    song.mix = await songMix(o);
    if (song.url) URL.revokeObjectURL(song.url);
    song.url = URL.createObjectURL(song.mix);
    const audio = $('#voice_cast_song_audio')[0];
    if (audio) { audio.src = song.url; audio.load(); }
    $('#voice_cast_song_result').prop('hidden', false);
    if (keep) await songKeepSave(o);
}

async function songMake({ fresh = false } = {}) {
    if (song.busy) return;
    const o = songSettings();
    if (!songPluginReady()) { songSync(); songStatus('아직 준비가 안 됐어요. 위의 안내를 확인해 주세요.'); return; }
    const missing = songMissing(o);
    if (missing) { songStatus(missing); return; }
    song.busy = true;
    $('#voice_cast_song_make, #voice_cast_song_new').addClass('vc_disabled');
    try {
        const sig = songMusicSig(o);
        if (fresh || song.musicSig !== sig || (!song.music && !(song.vocals && song.backing))) {
            Object.assign(song, { music: null, vocals: null, backing: null, sung: null, sungSig: '', spent: 0, musicSig: '', keepId: '' });
            if (o.source === 'make') {
                songStatus('🎵 1/4 노래를 만드는 중… (1~2분 걸려요)');
                const response = await songPost('/music', { prompt: songMusicPrompt(o), seconds: o.secs, instrumental: false }, '노래 만들기');
                const blob = await response.blob();
                if (!blob.size) throw new Error('음악 모델이 빈 소리를 돌려줬어요.');
                song.music = blob;
                song.spent += Number(response.headers.get('X-Character-Cost')) || 0;
            } else {
                songStatus('✂️ 파일에서 쓸 부분을 꺼내는 중…');
                const tooBig = (blob, mb) => {
                    if (blob.size > mb * 1024 * 1024) throw new Error(`꺼낸 부분이 ${mb}MB보다 커요. "쓸 길이"를 더 짧게 골라 주세요${o.cutLen ? '' : ' ("전체"는 3분 안쪽의 mp3에 맞아요)'}.`);
                    return blob;
                };
                if (o.source === 'song') {
                    song.music = tooBig(await songCut(song.songFile, o), SONG_SEND_MAX_MB.song);
                } else {
                    song.vocals = tooBig(await songCut(song.vocalFile, o), SONG_SEND_MAX_MB.vocal);
                    song.backing = await songCut(song.backingFile, o);
                }
            }
            song.musicSig = sig;
            await songWipSave(...SONG_WIP_PARTS);
        }
        if (!song.vocals || !song.backing) {
            songStatus('✂️ 2/4 보컬과 반주를 나누는 중…');
            const response = await songPost('/stems', { audio: await songBlobToBase64(song.music), mime: song.music.type || 'audio/mpeg' }, '보컬 분리');
            const json = await response.json();
            song.vocals = songBase64ToBlob(json.vocals, json.mime || 'audio/mpeg');
            song.backing = songBase64ToBlob(json.instrumental, json.mime || 'audio/mpeg');
            song.spent += Number(json.cost) || 0;
            await songWipSave('vocals', 'backing');
        }
        const sampleId = o.sample === 'file' ? `file:${songFileId(song.sampleFile)}` : `voice:${o.voice}:${o.lang}`;
        const wasSung = song.sung;
        const sungSig = [sig, sampleId, o.pitch, o.space.trim()].join('|');
        if (!song.sung || song.sungSig !== sungSig) {
            songStatus('🎙️ 3/4 목소리 샘플을 준비하는 중…');
            const sample = await songSample(o);
            if (sample.size > SONG_SEND_MAX_MB.sample * 1024 * 1024) throw new Error(`목소리 샘플이 ${SONG_SEND_MAX_MB.sample}MB보다 커요. 25초쯤으로 줄여 주세요.`);
            songStatus('🎤 3/4 목소리를 바꾸는 중… (줄을 서면 몇 분 걸릴 수 있어요)');
            const response = await songPost('/sing', {
                vocal: await songBlobToBase64(song.vocals),
                sample: await songBlobToBase64(sample),
                pitch: o.pitch,
                steps: SONG_STEPS,
                space: o.space.trim(),
            }, '목소리 바꾸기');
            const blob = await response.blob();
            if (!blob.size) throw new Error('변환 서비스가 빈 소리를 돌려줬어요.');
            song.sung = blob;
            song.sungSig = sungSig;
            if (wasSung) song.keepId = ''; // another voice or pitch is another song in the list
            await songWipSave('sung');
        }
        songStatus('🎚️ 4/4 합치는 중…');
        await songShow(o);
        songStatus(`✅ 다 됐어요.${song.spent ? ` 이 곡에 ElevenLabs 크레딧 ${Math.round(song.spent).toLocaleString()}을 썼어요.` : ''} "만든 노래"에 보관했어요. 목소리 크기와 울림은 아래에서 바로 바꿀 수 있어요.`);
    } catch (e) {
        console.warn(LOG, 'song failed', e);
        songStatus(e instanceof GenerationStopped ? '음성 생성이 멈춰 있어요. 위의 "음성 생성 중지"를 풀어 주세요.' : `⚠️ ${e?.message ?? e}`);
    } finally {
        song.busy = false;
        $('#voice_cast_song_make').removeClass('vc_disabled');
        songSync();
    }
}

/** A name for the finished song: from the description, or from the file it came from. */
function songTitle(o) {
    const from = o.source === 'song' ? song.songFile?.name : o.source === 'parts' ? song.vocalFile?.name : o.prompt;
    return String(from ?? '').replace(/\.[^.]+$/, '').trim() || 'song';
}

function bindSongUI() {
    const o = songSettings();
    const keep = () => { save(); songSync(); };
    $('#voice_cast_song_pitch').html(SONG_PITCHES.map(([v, name]) => `<option value="${v}">${name}</option>`).join(''));
    songFillVoices();
    $('#voice_cast_song_source').val(o.source).on('change', function () { o.source = String(this.value); songSettings(); keep(); });
    $('#voice_cast_song_prompt').val(o.prompt).on('input change', function () { o.prompt = String(this.value); keep(); });
    $('#voice_cast_song_lyrics').val(o.lyrics).on('input change', function () { o.lyrics = String(this.value); keep(); });
    $('#voice_cast_song_secs').val(String(o.secs)).on('change', function () { o.secs = Number(this.value); songSettings(); keep(); });
    $('#voice_cast_song_voice').on('change', function () { o.voice = String(this.value); keep(); });
    $('#voice_cast_song_gender').val(o.gender).on('change', function () { o.gender = String(this.value); songSettings(); keep(); });
    $('#voice_cast_song_range').val(o.range).on('change', function () { o.range = String(this.value); songSettings(); keep(); });
    $('#voice_cast_song_pitch').val(String(o.pitch)).on('change', function () { o.pitch = Number(this.value); songSettings(); keep(); });
    $('#voice_cast_song_sample').val(o.sample).on('change', function () { o.sample = String(this.value); songSettings(); keep(); });
    $('#voice_cast_song_lang').val(o.lang).on('change', function () { o.lang = String(this.value); songSettings(); keep(); });
    $('#voice_cast_song_space').val(o.space).on('input change', function () { o.space = String(this.value).trim(); keep(); });

    // one hidden file box serves every "고르기" button; the button says which file it is for
    let slot = '';
    $('#voice_cast_song_form').on('click keydown', '.vc_song_pick_btn', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        slot = String(this.dataset.slot ?? '');
        $('#voice_cast_song_pick').attr('accept', slot === 'sampleFile' ? 'audio/*' : 'audio/*,video/*').trigger('click');
    });
    $('#voice_cast_song_pick').on('change', function () {
        const file = this.files?.[0] ?? null;
        this.value = '';
        const max = SONG_FILE_MAX_MB[slot];
        if (!file || !max) return;
        if (file.size > max * 1024 * 1024) { songStatus(`⚠️ ${file.name}: ${max}MB보다 커서 여기서는 못 열어요.`); return; }
        song[slot] = file;
        songStatus('');
        songSync();
    });

    const start = () => { $('#voice_cast_song_cut_start').val(songClock(songSettings().cutStart)); };
    start();
    $('#voice_cast_song_cut_start').on('change', function () { o.cutStart = songSeconds(this.value); start(); keep(); });
    $('#voice_cast_song_cut_len').val(String(o.cutLen)).on('change', function () { o.cutLen = Number(this.value); songSettings(); keep(); });
    $('#voice_cast_song_cut_here').on('click', () => {
        const at = Number($('#voice_cast_song_preview')[0]?.currentTime);
        if (!Number.isFinite(at)) return;
        o.cutStart = Math.floor(at);
        start();
        keep();
    });
    $('#voice_cast_song_make').on('click', () => { songMake().catch(() => {}); });
    $('#voice_cast_song_new').on('click', async () => {
        if (song.busy || !song.music || songSettings().source !== 'make') return;
        const ok = await SillyTavern.getContext().Popup.show.confirm('새 곡으로 다시 만들까요?', '지금 곡은 사라지고, 노래를 처음부터 새로 만들어요. ElevenLabs 크레딧을 다시 써요.');
        if (ok) songMake({ fresh: true }).catch(() => {});
    });
    $('#voice_cast_song_check').on('click', async () => {
        songStatus('확인하는 중…');
        await probeSoundPlugin();
        songStatus('');
    });

    let again = 0;
    const remix = () => {
        clearTimeout(again);
        again = setTimeout(async () => {
            if (song.busy || !song.sung || !song.backing) return;
            try { await songShow(songSettings()); } catch (e) { songStatus(`⚠️ ${e?.message ?? e}`); }
        }, 350);
    };
    const labels = () => {
        $('#voice_cast_song_vocal_val').text(`${Math.round(Number(o.vocal) * 100)}%`);
        $('#voice_cast_song_reverb_val').text(`${Math.round(Number(o.reverb) * 100)}%`);
    };
    $('#voice_cast_song_vocal').val(String(o.vocal)).on('input', function () { o.vocal = Number(this.value); labels(); }).on('change', function () { o.vocal = Number(this.value); labels(); save(); remix(); });
    $('#voice_cast_song_reverb').val(String(o.reverb)).on('input', function () { o.reverb = Number(this.value); labels(); }).on('change', function () { o.reverb = Number(this.value); labels(); save(); remix(); });
    $('#voice_cast_song_polish').prop('checked', o.polish).on('change', function () { o.polish = !!this.checked; save(); remix(); });
    $('#voice_cast_song_double').prop('checked', o.double).on('change', function () { o.double = !!this.checked; save(); remix(); });
    labels();
    $('#voice_cast_song_save').on('click', () => { if (song.mix) directDownload(song.mix, `${safeFileName(songTitle(songSettings())).slice(0, 40) || 'song'}.wav`); });
    $('#voice_cast_song_keep').on('click', async () => {
        if (!song.mix) return;
        try {
            const name = await saveMusicEntry(song.mix, songTitle(songSettings()), { loopify: false });
            songStatus(`🎵 "${name}"(으)로 배경음악 목록에 넣었어요. 🎵 배경음악 탭에서 이름을 고치거나 지울 수 있어요.`);
        } catch (e) {
            songStatus(`⚠️ ${e?.message ?? e}`);
        }
    });
    $('#voice_cast_song_kept').on('click keydown', '.vc_btn', async function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const id = String($(this).closest('.vc_song_kept_row').data('id') ?? '');
        const s = getSettings();
        const entry = (Array.isArray(s.songs) ? s.songs : []).find(x => x.id === id);
        const st = songStore();
        if (!entry || !st) return;
        try {
            if (this.classList.contains('vc_song_kept_del')) {
                const ok = await SillyTavern.getContext().Popup.show.confirm('이 노래를 지울까요?', escapeHtml(entry.name));
                if (!ok) return;
                await st.removeItem(`kept:${id}`);
                s.songs = s.songs.filter(x => x.id !== id);
                save();
                renderSongKept();
                return;
            }
            const blob = await st.getItem(`kept:${id}`);
            if (!(blob instanceof Blob)) { songStatus('⚠️ 이 노래의 파일을 찾지 못했어요. 브라우저 저장소가 비워졌을 수 있어요.'); return; }
            if (this.classList.contains('vc_song_kept_dl')) { directDownload(blob, `${safeFileName(entry.name).slice(0, 60) || 'song'}.wav`); return; }
            const player = $('#voice_cast_song_kept_audio')[0];
            if (player._vcUrl) URL.revokeObjectURL(player._vcUrl);
            player._vcUrl = URL.createObjectURL(blob);
            player.src = player._vcUrl;
            player.hidden = false;
            player.play().catch(() => {});
        } catch (err) {
            songStatus(`⚠️ ${err?.message ?? err}`);
        }
    });
    renderSongKept();
    $('#voice_cast_settings').on('vc:open', () => { songFillVoices(); songSync(); });
    songSync();
    songWipLoad();
}

// --- 🎙️ 대사 스튜디오 ------------------------------------------------------------
// Lines typed by the user, each with a voice (or a character from the cast), read exactly as written.
// Nothing here goes through the classifier or touches a chat message.
// Tags ElevenLabs lists for its tag-reading models (v3 / v4), grouped the way its own tag list groups them.
// The model takes free wording too — these are the ones it names, with a short Korean gloss for the picker.
const DIRECT_TAGS = [
    ['감정', [
        ['excited', '신나서'], ['happy', '기쁘게'], ['playful', '장난스럽게'], ['amazed', '감탄하며'], ['proud', '뿌듯하게'], ['curious', '궁금해서'],
        ['thoughtful', '생각에 잠겨'], ['peaceful', '평온하게'], ['sad', '슬프게'], ['angry', '화나서'], ['annoyed', '짜증 나서'], ['frustrated', '답답해서'],
        ['bitter', '씁쓸하게'], ['sarcastic', '비꼬듯'], ['anxious', '불안하게'], ['scared', '겁먹어서'], ['surprised', '놀라서'], ['confused', '당황해서'],
        ['tired', '지쳐서'], ['bored', '지루하게'], ['sleepy', '졸려서'], ['drowsy', '나른하게'], ['groggy', '잠이 덜 깨서'],
        ['delighted', '반가워서'], ['reassuring', '안심시키듯'], ['sympathetic', '안쓰러워하며'], ['sheepish', '머쓱하게'], ['mischievous', '짓궂게'],
        ['dismissive', '귀찮다는 듯'], ['alarmed', '깜짝 놀라'], ['panicking', '허둥지둥'], ['desperate', '절박하게'], ['impressed', '감탄해서'],
        ['hopeful', '희망에 차서'], ['optimistic', '낙관적으로'], ['trusting', '믿는다는 듯'], ['intrigued', '흥미가 생겨서'], ['puzzled', '갸우뚱하며'], ['in disbelief', '못 믿겠다는 듯'],
        ['smug', '우쭐해서'], ['triumphant', '의기양양하게'], ['powerful', '힘 있게'], ['startled', '흠칫 놀라'], ['jittery', '안절부절'], ['frazzled', '정신없이'],
        ['let down', '실망해서'], ['critical', '못마땅하게'], ['disgusted', '역겨워하며'], ['repelled', '질색하며'], ['aggressive', '공격적으로'],
    ]],
    ['말하는 방식', [
        ['whispers', '속삭이며'], ['shouts', '소리치며'], ['softly', '부드럽게'], ['quietly', '조용히'], ['hushed', '숨죽여'],
        ['barely audible', '들릴 듯 말 듯'], ['mumbling', '웅얼웅얼'], ['low', '낮게'], ['threatening', '위협적으로'], ['booming', '쩌렁쩌렁하게'], ['deadpan', '무표정하게'], ['dramatically', '극적으로'],
    ]],
    ['속도 · 쉼', [
        ['slowly', '천천히'], ['rushed', '급하게'], ['speedy', '빠르게'], ['drawn out', '늘어지게'], ['snappy', '딱딱 끊어서'], ['short pause', '짧게 쉼'], ['long pause', '길게 쉼'],
    ]],
    ['반응 소리', [
        ['laughs', '웃음'], ['chuckles', '낮게 웃음'], ['giggles', '킥킥'], ['scoffs', '코웃음'], ['tsk', '쯧 혀 차기'], ['sighs', '한숨'],
        ['groans', '끙 앓는 소리'], ['yawns', '하품'], ['lip smack', '입맛 다심'], ['swallows', '침 삼킴'], ['gulps', '꿀꺽'], ['sniffles', '훌쩍'],
        ['laughs harder', '더 크게 웃음'], ['cracking up', '빵 터짐'], ['frustrated sigh', '답답한 한숨'], ['happy gasp', '기뻐서 헉'], ['hums', '흥얼거림'], ['gasps', '헉'], ['clears throat', '헛기침'],
        ['exhales sharply', '숨을 훅 내쉼'], ['inhales deeply', '깊게 들이쉼'], ['crying', '울면서'], ['starts crying', '울기 시작'],
    ]],
    ['🔞 친밀한 장면', [
        ['breathy', '숨 섞인'], ['breathless', '숨이 차서'], ['husky', '허스키하게'], ['husky and low', '낮고 허스키하게'], ['sultry', '농염하게'],
        ['needy', '애타게'], ['dazed', '몽롱하게'], ['voice trembling', '목소리 떨리며'], ['strained', '참으며'],
        ['soft moan', '작은 신음'], ['stifled moan', '참는 신음'], ['moans', '신음'], ['low groan', '낮은 신음'], ['grunts', '끙'],
        ['panting', '헐떡이며'], ['heavy breathing', '거친 숨'], ['ragged breathing', '흐트러진 숨'], ['shaky breath', '떨리는 숨'],
        ['sharp inhale', '숨 들이켬'], ['whimpers', '낑낑'], ['purring', '가르랑'],
    ], 'adult'],
    ['억양', [
        ['British accent', '영국'], ['American accent', '미국'], ['Australian accent', '호주'], ['Irish accent', '아일랜드'],
        ['French accent', '프랑스'], ['German accent', '독일'], ['Russian accent', '러시아'], ['strong French accent', '프랑스 · 강하게'],
    ]],
];
let directFocus = 0; // row whose text box was used last (tags from the list go there)

const DIRECT_MAX_ROWS = 20;
const DIRECT_MAX_CHARS = 1500;
let directAudio = null;
let directRun = 0;

function directRows() {
    const s = getSettings();
    if (!Array.isArray(s.directLines)) s.directLines = [];
    if (!s.directLines.length) s.directLines.push({ who: '', text: '' });
    return s.directLines;
}

/** Characters from the cast first (their voice, accent and volume apply), then every voice. */
/** Voices load after the studio is drawn → refresh its pickers (Gemini / MiniMax voices too), keeping each choice. */
function directFillVoices() {
    document.querySelectorAll('#voice_cast_direct_list .vc_direct_who').forEach(sel => {
        const keep = sel.value;
        sel.innerHTML = directWhoOptions(keep);
        sel.value = keep;
    });
}

function directWhoOptions(selected) {
    const userName = SillyTavern.getContext().name1;
    const names = [];
    for (const e of allCastEntries()) {
        const n = entryNames(e, userName)[0] ? String(e.names ?? '').split(',')[0].trim() : '';
        if (n && !names.includes(n)) names.push(n);
    }
    const out = [`<option value="">(기본 목소리)</option>`, `<option value="sfx"${selected === 'sfx' ? ' selected' : ''}>🔔 효과음</option>`, `<option value="music"${selected === 'music' ? ' selected' : ''}>🎵 음악</option>`];
    if (names.length) {
        out.push('<optgroup label="캐릭터 (캐스트 설정 적용)">');
        for (const n of names) out.push(`<option value="c:${escapeHtml(n)}"${selected === `c:${n}` ? ' selected' : ''}>🎭 ${escapeHtml(n)}</option>`);
        out.push('</optgroup>');
    }
    out.push('<optgroup label="목소리">');
    for (const v of voiceList) {
        const g = (v.gender ? ` · ${v.gender}` : '') + (v.category ? ` · ${v.category}` : '');
        out.push(`<option value="v:${escapeHtml(v.id)}"${selected === `v:${v.id}` ? ' selected' : ''}>${escapeHtml(v.name)}${g}</option>`);
    }
    out.push('</optgroup>');
    const known = !selected || selected === 'sfx' || selected === 'music' || names.some(n => selected === `c:${n}`) || voiceList.some(v => selected === `v:${v.id}`);
    if (!known) out.push(`<option value="${escapeHtml(selected)}" selected>(저장된 선택: ${escapeHtml(selected.slice(2, 14))}…)</option>`);
    return out.join('');
}

/** A typed row as a script line. The text is sent as written; a character adds only its own standing tags. */
function directLine(row) {
    const who = String(row?.who ?? '');
    const line = { type: 'speech', speaker: '', gender: 'u', tag: '', text: String(row?.text ?? '').trim().slice(0, DIRECT_MAX_CHARS) };
    if (who === 'sfx') {
        // a sound: "zipper" or "[zipper]" both work
        const name = line.text.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim();
        const sound = { ...line, type: 'sfx', speaker: 'SFX', text: name ? `[${name}]` : '' };
        if (row.fresh) sound.voiceId = SFXGEN_VOICE;
        return sound;
    }
    if (who.startsWith('c:')) line.speaker = who.slice(2);
    else if (who.startsWith('v:')) line.voiceId = who.slice(2);
    return line;
}

/** A sound row that names two sounds ("ding and door creak") becomes one row per sound. */
function directParts(row) {
    if (String(row?.who ?? '') !== 'sfx' || row.fresh) return [row]; // "일렙으로 생성": the whole description is one sound
    const parts = String(row.text ?? '').replace(/[[\]]/g, ' ').split(/\s+(?:and then|and|then|followed by)\s+/i).map(t => t.trim()).filter(Boolean);
    return parts.length > 1 ? parts.map(text => ({ who: 'sfx', text })) : [row];
}

async function directMake(row) {
    if (String(row?.who ?? '') === 'music') {
        if (!String(row.text ?? '').trim()) return null;
        const text = musicGenText(row);
        musicGenLast = null;
        const made = await synthesize(text, MUSICGEN_VOICE, {});
        const fresh = musicGenLast?.text === text;
        const how = fresh ? `새로 만듦${musicGenLast.cost ? ` (${musicGenLast.cost} 크레딧)` : ''}` : '저장해 둔 것 (크레딧 X)';
        return { ...made, line: { type: 'sfx', speaker: 'SFX', gender: 'u', tag: '', text: '[music]' }, how, music: true };
    }
    const line = directLine(row);
    if (!line.text) return null;
    const sfx = line.type === 'sfx';
    if (sfx && isSfxStop(line)) return null;
    const localSfx = sfx ? localSfxFor(line) : ''; // "일렙으로 생성" on the row makes this skip the files
    const voiceId = pickVoice(line) || (localSfx ? 'local-sfx' : '');
    if (!voiceId) {
        throw new Error(sfx
            ? '이 소리는 파일이 없고, 만들 방법도 꺼져 있어요. 🔔 효과음 탭에서 "없는 소리는 ElevenLabs로 만들기"를 확인해 주세요.'
            : '목소리가 없어요. 줄마다 목소리를 고르거나 🎭 목소리 · 캐스트에서 기본 목소리를 정해 주세요.');
    }
    const ttsText = buildTtsText(line, voiceId);
    if (voiceId === SFXGEN_VOICE) sfxGenLast = null;
    const made = await synthesize(ttsText, voiceId, { ...voiceSettingsFor(line), localSfx });
    let how = !sfx ? '' : localSfx ? '내장·내 소리 파일' : voiceId === SFXGEN_VOICE ? '효과음 모델' : '목소리가 흉내';
    if (voiceId === SFXGEN_VOICE && !localSfx) {
        how += sfxGenLast?.text === ttsText
            ? (sfxGenLast.cost ? ` · 새로 만듦 (${sfxGenLast.cost} 크레딧)` : ' · 새로 만듦')
            : ' · 저장해 둔 소리 (크레딧 X)';
    }
    // a voice row with nothing but [tags]: the voice acts the sound out — say so, it is easy to take for a sound row
    const tagOnly = !sfx && !line.text.replace(/\[[^\]]*\]/g, '').replace(/[\s.…~!?,]+/g, '');
    return { ...made, line, how, tagOnly };
}

function directStatus(text) {
    $('#voice_cast_direct_status').text(text ?? '');
}

function directStop() {
    directRun++;
    try { directAudio?.pause(); } catch { /* ignore */ }
    directAudio = null;
    $('#voice_cast_direct_list .vc_direct_row').removeClass('vc_playing vc_loading');
}

function directError(e) {
    if (e instanceof GenerationStopped) {
        directStatus('음성 생성이 멈춰 있어요. 위의 "음성 생성 중지"를 풀어 주세요.');
        return;
    }
    console.warn(LOG, 'direct read failed', e);
    directStatus(`⚠️ ${e?.message ?? e}`);
}

/** Read the given rows in order (all rows when none are given). */
async function directPlay(indices = null) {
    const rows = directRows();
    const list = (indices ?? rows.map((_, i) => i)).filter(i => String(rows[i]?.text ?? '').trim());
    if (!list.length) { directStatus('읽을 글이 없어요.'); return; }
    stopPlayback();
    directStop();
    const run = directRun;
    const notes = [];
    directStatus('');
    try {
        for (const i of list) {
          const $row = $(`#voice_cast_direct_list .vc_direct_row[data-i="${i}"]`);
          for (const part of directParts(rows[i])) {
            $row.addClass('vc_loading');
            if (String(part.who ?? '') === 'music') directStatus([...notes, '🎵 음악 만드는 중… (조금 걸려요)'].join('  →  '));
            const made = await directMake(part);
            $row.removeClass('vc_loading');
            if (run !== directRun) return;
            if (!made?.url) continue;
            $row.addClass('vc_playing');
            if (made.how) { notes.push(made.music ? `🎵 음악: ${made.how}` : `🔔 ${parseSfx(made.line.text).name}: ${made.how}`); directStatus(notes.join('  →  ')); }
            else if (made.tagOnly) directStatus('🗣️ 목소리가 연기한 소리예요. 효과음으로 만들려면 그 줄의 목소리 칸에서 🔔 효과음을 골라요.');
            await new Promise((resolve) => {
                const audio = new Audio(made.url);
                const master = Number(getSettings().volume);
                const fx = made.line.type === 'sfx' ? parseSfx(made.line.text) : null;
                const vol = (Number.isNaN(master) ? 1 : Math.max(0, master)) * castVolumeFor(made.line) * (fx?.gain ?? 1);
                audio.volume = Math.min(1, vol);
                const own = Number(findCastEntry(made.line.speaker)?.rate);
                audio.playbackRate = Math.min(2, Math.max(0.5, (Number(getSettings().rate) || 1) * (own > 0 ? own : 1)));
                audio.preservesPitch = true;
                if (vol > 1) boostAudio(audio, vol);
                directAudio = audio;
                audio.onended = resolve;
                audio.onerror = resolve;
                audio.onpause = () => { if (run !== directRun) resolve(); };
                audio.play().catch(resolve);
            });
            $row.removeClass('vc_playing');
            if (run !== directRun) return;
            await sleep(250);
          }
        }
    } catch (e) {
        if (run === directRun) directError(e);
    } finally {
        if (run === directRun) $('#voice_cast_direct_list .vc_direct_row').removeClass('vc_playing vc_loading');
    }
}

function encodeWav(channels, sampleRate) {
    const n = channels[0].length;
    const ch = channels.length;
    let peak = 0;
    for (const data of channels) for (let i = 0; i < n; i++) { const a = Math.abs(data[i]); if (a > peak) peak = a; }
    const k = peak > 0.98 ? 0.98 / peak : 1;
    const buf = new ArrayBuffer(44 + n * ch * 2);
    const v = new DataView(buf);
    const str = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * ch * 2, true);
    let o = 44;
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < ch; c++) {
            const x = Math.max(-1, Math.min(1, channels[c][i] * k));
            v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
            o += 2;
        }
    }
    return new Blob([buf], { type: 'audio/wav' });
}

/**
 * A piece of music that repeats without a click: its ending is blended into its beginning (equal power),
 * so the loop comes round on a point the piece passes through anyway. Returns the audio as it was when
 * it cannot be worked on.
 */
async function makeSeamlessLoop(blob) {
    try {
        const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
        if (!OAC) return blob;
        const buf = await new OAC(2, 1, 44100).decodeAudioData(await blob.arrayBuffer());
        const n = buf.length;
        const f = Math.floor(Math.min(2, buf.duration * 0.15) * buf.sampleRate);
        if (!(f > 0) || n < f * 4) return blob;
        // long pieces are kept in one channel so the file stays small
        const stereo = buf.numberOfChannels > 1 && buf.duration <= 32;
        const src = [];
        if (stereo) { src.push(buf.getChannelData(0), buf.getChannelData(1)); }
        else {
            const mono = new Float32Array(n);
            for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels; }
            src.push(mono);
        }
        const len = n - f;
        const out = src.map((x) => {
            const y = new Float32Array(len);
            const body = len - f;
            for (let i = 0; i < body; i++) y[i] = x[i + f];
            for (let i = 0; i < f; i++) {
                const t = (i / f) * Math.PI / 2;
                y[body + i] = x[body + i + f] * Math.cos(t) + x[i] * Math.sin(t);
            }
            return y;
        });
        return encodeWav(out, buf.sampleRate);
    } catch (e) {
        console.warn(LOG, 'loop not made, keeping the audio as it is', e);
        return blob;
    }
}

/** Put a piece of music into the 🎵 배경음악 list under a short mood name taken from its description. */
async function saveMusicEntry(blob, description, { loopify = true, prompt = '' } = {}) {
    const st = getCustomSfxStore();
    if (!st) throw new Error('이 브라우저에서는 파일을 저장할 수 없어요.');
    const s = getSettings();
    if (!Array.isArray(s.customSfx)) s.customSfx = [];
    const skip = ['music', 'bgm', 'the', 'a', 'an', 'and', 'with', 'of', 'for', 'in', 'on', 'to'];
    // made for a scene: the whole description is the mood name, so the classifier can ask for it again by that name
    const words = String(description ?? '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w && !skip.includes(w)).slice(0, prompt ? 4 : 2);
    const base = `${words.join(' ') || 'scene'} music`;
    const taken = new Set(s.customSfx.map(c => String(c.words ?? '').split(',')[0].trim().toLowerCase()));
    let name = base;
    for (let k = 2; taken.has(name); k++) name = `${base} ${k}`;
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    await st.setItem(id, loopify ? await makeSeamlessLoop(blob) : blob);
    s.customSfx.push({ id, name: String(description ?? '').trim().slice(0, 60) || name, words: name, loop: true, music: true, ...(prompt ? { prompt: musicWords(prompt) } : {}) });
    save();
    renderCustomSfxList();
    setTimeout(updateInlinePrompt, 0);
    return name;
}

/** Save the sound of a sound row as an own sound: kept for good, and used whenever that sound comes up. */
async function directKeepSfx(i) {
    const row = directRows()[i];
    if (!row || String(row.who ?? '') !== 'sfx' || !String(row.text ?? '').trim()) { directStatus('먼저 효과음 줄에 소리 이름을 적어 주세요.'); return; }
    const st = getCustomSfxStore();
    if (!st) { directStatus('⚠️ 이 브라우저에서는 파일을 저장할 수 없어요.'); return; }
    const s = getSettings();
    if (!Array.isArray(s.customSfx)) s.customSfx = [];
    directStatus('🔔 저장할 소리를 준비하는 중…');
    try {
        const saved = [];
        for (const part of directParts(row)) {
            const made = await directMake(part);
            if (!made?.url) continue;
            const name = parseSfx(made.line.text).name;
            if (isLocalSfxKey(made.key)) { saved.push(`${name}(이미 파일이 있어요)`); continue; }
            const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
            await st.setItem(id, await (await fetch(made.url)).blob());
            s.customSfx.push({ id, name, words: name });
            saved.push(name);
        }
        if (!saved.length) return;
        save();
        renderCustomSfxList();
        setTimeout(updateInlinePrompt, 0);
        directStatus(`🔔 내 효과음에 저장했어요: ${saved.join(', ')}. 🔔 효과음 → 내 효과음에서 단어를 고치거나 지울 수 있어요.`);
    } catch (e) {
        directError(e);
    }
}

/** Save the music of a row into the 🎵 배경음악 list, so scenes can use it as background music. */
async function directKeepMusic(i) {
    const row = directRows()[i];
    if (!row || String(row.who ?? '') !== 'music' || !String(row.text ?? '').trim()) { directStatus('먼저 음악 줄에 분위기를 적어 주세요.'); return; }
    directStatus('🎵 저장할 음악을 준비하는 중…');
    try {
        const made = await directMake(row);
        if (!made?.url) return;
        const name = await saveMusicEntry(await (await fetch(made.url)).blob(), row.text);
        directStatus(`🎵 "${name}"(으)로 저장했어요. 채팅에서 분위기가 맞으면 배경음악으로 깔려요. 🎵 배경음악 탭에서 이름을 고치거나 지울 수 있어요.`);
    } catch (e) {
        directError(e);
    }
}

function directDownload(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** One row → its audio file as it came; several rows → one WAV, in order, with each row's volume. */
async function directSave(indices = null) {
    const rows = directRows();
    const list = (indices ?? rows.map((_, i) => i)).filter(i => String(rows[i]?.text ?? '').trim());
    if (!list.length) { directStatus('저장할 글이 없어요.'); return; }
    directStatus('만드는 중…');
    try {
        const made = [];
        for (const i of list) {
            for (const part of directParts(rows[i])) {
                const m = await directMake(part);
                if (m?.url) made.push(m);
            }
        }
        if (!made.length) { directStatus('저장할 음성이 없어요.'); return; }
        const base = safeFileName(made[0].line.text.replace(/\[[^\]]*\]/g, ' ').replace(/[.!?,~…]+/g, ' ')).slice(0, 24);
        if (made.length === 1) {
            const blob = await (await fetch(made[0].url)).blob();
            directDownload(blob, `${base}.${/wav/i.test(blob.type) ? 'wav' : 'mp3'}`);
        } else {
            const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
            if (!OAC) throw new Error('이 브라우저에서는 한 파일로 합칠 수 없어요. 줄마다 따로 받아 주세요.');
            const SR = 44100;
            const GAP = 0.35;
            const decoder = new OAC(1, 1, SR);
            const bufs = [];
            for (const m of made) bufs.push(await decoder.decodeAudioData(await (await fetch(m.url)).arrayBuffer()));
            const total = bufs.reduce((t, b) => t + b.duration + GAP, 0);
            const ctx = new OAC(1, Math.ceil(total * SR), SR);
            let at = 0;
            bufs.forEach((buf, k) => {
                const node = ctx.createBufferSource();
                node.buffer = buf;
                const g = ctx.createGain();
                g.gain.value = castVolumeFor(made[k].line);
                node.connect(g).connect(ctx.destination);
                node.start(at);
                at += buf.duration + GAP;
            });
            const mixed = await ctx.startRendering();
            directDownload(encodeWavMono(mixed.getChannelData(0), SR), `${base}.wav`);
        }
        directStatus('저장했어요.');
    } catch (e) {
        directError(e);
    }
}

/** A sound row looks different from a spoken one, and asks for a sound name. */
function directRowKind($row, row) {
    const sfx = String(row?.who ?? '') === 'sfx';
    const music = String(row?.who ?? '') === 'music';
    $row.toggleClass('vc_direct_sfx', sfx).toggleClass('vc_direct_music', music);
    $row.find('.vc_direct_secs').toggle(music).val(String(MUSIC_LENGTHS.includes(Number(row?.secs)) ? Number(row.secs) : MUSIC_DEFAULT_SECONDS));
    $row.find('.vc_direct_vocal').toggle(music).toggleClass('vc_on', music && !!row?.vocal).attr('aria-pressed', String(music && !!row?.vocal));
    $row.find('.vc_direct_keep').toggle(music || sfx)
        .attr('title', music ? '이 음악을 🎵 배경음악 목록에 저장해요. 그러면 채팅에서 장면 배경음악으로 깔려요.' : '이 소리를 내 효과음에 저장해요. 그러면 저장된 음성을 지워도 남고, 같은 소리가 나올 때마다 이걸 써요 (크레딧 X).')
        .find('span').text(music ? '배경음악으로 저장' : '내 효과음에 저장');
    $row.find('.vc_direct_fresh').toggle(sfx).toggleClass('vc_on', sfx && !!row?.fresh).attr('aria-pressed', String(sfx && !!row?.fresh));
    $row.find('.vc_direct_text').attr('placeholder', music ? '분위기를 영어로: rainy night jazz, slow piano' : sfx ? '소리 이름을 영어로: zipper' : '[cheerful] 안녕!').attr('rows', sfx ? 1 : 2);
}

function renderDirect() {
    const $list = $('#voice_cast_direct_list');
    if (!$list.length) return;
    const rows = directRows();
    $list.empty();
    rows.forEach((row, i) => {
        const $row = $(`
            <div class="vc_direct_row" data-i="${i}">
                <div class="vc_direct_head">
                    <select class="vc_field vc_direct_who" title="이 줄을 읽을 목소리"></select>
                    <div class="vc_btn vc_direct_fresh" role="button" tabindex="0" aria-pressed="false" title="켜면 내장·내 소리 파일을 건너뛰고, 적은 설명 그대로 새 소리를 만들어요 (크레딧 사용)"><i class="fa-solid fa-wand-magic-sparkles"></i><span>일렙으로 생성</span></div>
                    <select class="vc_field vc_direct_secs" style="width:auto" title="음악 길이 (길수록 크레딧이 더 들어요)">
                        <option value="10">10초</option><option value="15">15초</option><option value="30">30초</option><option value="60">1분</option><option value="120">2분</option>
                    </select>
                    <div class="vc_btn vc_direct_vocal" role="button" tabindex="0" aria-pressed="false" title="켜면 노래(보컬)가 들어갈 수 있어요. 꺼 두면 연주곡만 나와요. 가사는 글에 같이 적어요."><i class="fa-solid fa-microphone-lines"></i><span>보컬</span></div>
                    <div class="vc_btn vc_direct_keep" role="button" tabindex="0" title="이 음악을 🎵 배경음악 목록에 저장해요. 그러면 채팅에서 장면 배경음악으로 깔려요."><i class="fa-solid fa-floppy-disk"></i><span>배경음악으로 저장</span></div>
                    <div class="vc_icon_btn vc_direct_one fa-solid fa-play" role="button" tabindex="0" title="이 줄만 읽기"></div>
                    <div class="vc_icon_btn vc_direct_dl fa-solid fa-download" role="button" tabindex="0" title="이 줄만 파일로 받기"></div>
                    <div class="vc_icon_btn vc_direct_del fa-solid fa-trash-can" role="button" tabindex="0" title="이 줄 지우기"></div>
                </div>
                <textarea class="vc_field vc_direct_text" rows="2" maxlength="${DIRECT_MAX_CHARS}" ></textarea>
            </div>`);
        $row.find('.vc_direct_who').html(directWhoOptions(String(row.who ?? '')));
        $row.find('.vc_direct_text').val(row.text ?? '');
        directRowKind($row, row);
        $list.append($row);
    });
    $('#voice_cast_direct_add, #voice_cast_direct_add_sfx, #voice_cast_direct_add_music').toggleClass('vc_disabled', rows.length >= DIRECT_MAX_ROWS);
}

/** Put "[tag] " into the text box used last, where the cursor is. */
function directInsertTag(tag) {
    const rows = directRows();
    const i = Math.min(Math.max(0, directFocus), rows.length - 1);
    const box = $(`#voice_cast_direct_list .vc_direct_row[data-i="${i}"] .vc_direct_text`)[0];
    if (!box) return;
    const text = String(box.value ?? '');
    const start = box.selectionStart ?? text.length;
    const end = box.selectionEnd ?? start;
    const piece = `[${tag}] `;
    const next = (text.slice(0, start) + piece + text.slice(end)).slice(0, DIRECT_MAX_CHARS);
    box.value = next;
    rows[i].text = next;
    save();
    try { box.focus(); box.setSelectionRange(start + piece.length, start + piece.length); } catch { /* ignore */ }
}

function renderDirectTags() {
    const $box = $('#voice_cast_direct_tags');
    if (!$box.length) return;
    // 🔞 tags only while '성인 장면 효과음' is on
    if ($box.children().length) { $box.find('.vc_direct_tag_adult').toggle(!!getSettings().adultSfx); return; }
    for (const [group, tags, kind] of DIRECT_TAGS) {
        const $g = $('<div class="vc_direct_tag_group"><div class="vc_direct_tag_title"></div><div class="vc_direct_tag_chips"></div></div>');
        if (kind === 'adult') $g.addClass('vc_direct_tag_adult').toggle(!!getSettings().adultSfx);
        $g.find('.vc_direct_tag_title').text(group);
        for (const [tag, ko] of tags) {
            const $c = $('<div class="vc_btn vc_direct_tag" role="button" tabindex="0"><b></b><small></small></div>');
            $c.attr('data-tag', tag).attr('title', `[${tag}] 넣기`);
            $c.find('b').text(tag);
            $c.find('small').text(ko);
            $g.find('.vc_direct_tag_chips').append($c);
        }
        $box.append($g);
    }
}

function bindDirectUI() {
    const rowOf = el => Number($(el).closest('.vc_direct_row').attr('data-i'));
    renderDirectTags();
    $('#voice_cast_direct_tags').on('mousedown', '.vc_direct_tag', (e) => e.preventDefault()) // keep the cursor where it is
        .on('click keydown', '.vc_direct_tag', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            directInsertTag(String(this.dataset.tag));
        });
    $('#voice_cast_direct_list').on('focusin', '.vc_direct_text', function () { directFocus = rowOf(this); });
    $('#voice_cast_direct_list')
        .on('change', '.vc_direct_who', function () {
            const row = directRows()[rowOf(this)];
            if (!row) return;
            row.who = String($(this).val() ?? '');
            save();
            directRowKind($(this).closest('.vc_direct_row'), row);
        })
        .on('input change', '.vc_direct_text', function () {
            const row = directRows()[rowOf(this)];
            if (!row) return;
            row.text = String($(this).val() ?? '').slice(0, DIRECT_MAX_CHARS);
            save();
        })
        .on('click keydown', '.vc_direct_fresh', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            const row = directRows()[rowOf(this)];
            if (!row) return;
            if (row.fresh) delete row.fresh; else row.fresh = true;
            save();
            directRowKind($(this).closest('.vc_direct_row'), row);
            if (row.fresh && !sfxGenReady()) directStatus('효과음 모델(서버 플러그인)이 연결돼 있어야 돼요. 지금은 평소처럼 파일이나 목소리로 나와요. 🔔 효과음 탭에서 확인해 주세요.');
        })
        .on('change', '.vc_direct_secs', function () {
            const row = directRows()[rowOf(this)];
            if (!row) return;
            row.secs = Number(this.value) || MUSIC_DEFAULT_SECONDS;
            save();
        })
        .on('click keydown', '.vc_direct_vocal', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            const row = directRows()[rowOf(this)];
            if (!row) return;
            if (row.vocal) delete row.vocal; else row.vocal = true;
            save();
            directRowKind($(this).closest('.vc_direct_row'), row);
        })
        .on('click keydown', '.vc_direct_keep', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            const row = directRows()[rowOf(this)];
            if (String(row?.who ?? '') === 'sfx') directKeepSfx(rowOf(this)); else directKeepMusic(rowOf(this));
        })
        .on('click', '.vc_direct_one', function () { directPlay([rowOf(this)]); })
        .on('click', '.vc_direct_dl', function () { directSave([rowOf(this)]); })
        .on('click', '.vc_direct_del', function () {
            const rows = directRows();
            directStop();
            rows.splice(rowOf(this), 1);
            save();
            renderDirect();
        });
    const addRow = (kind) => {
        const sfx = kind === true || kind === 'sfx' || kind === 'music';
        const rows = directRows();
        if (rows.length >= DIRECT_MAX_ROWS) { directStatus(`줄은 ${DIRECT_MAX_ROWS}개까지 만들 수 있어요.`); return; }
        // a new spoken row starts with the voice of the last spoken row
        const lastVoice = [...rows].reverse().find(r => String(r.who ?? '') !== 'sfx')?.who ?? '';
        const only = rows.length === 1 && !String(rows[0].text ?? '').trim();
        const row = { who: kind === 'music' ? 'music' : sfx ? 'sfx' : String(lastVoice), text: '' };
        if (only && sfx) rows[0] = row; else rows.push(row); // the empty first row becomes the sound row
        save();
        renderDirect();
        $('#voice_cast_direct_list .vc_direct_text').last().trigger('focus');
    };
    $('#voice_cast_direct_add').on('click', () => addRow(false));
    $('#voice_cast_direct_add_sfx').on('click', () => addRow(true));
    $('#voice_cast_direct_add_music').on('click', () => addRow('music'));
    $('#voice_cast_direct_play').on('click', () => directPlay());
    $('#voice_cast_direct_stop').on('click', () => { directStop(); directStatus(''); });
    $('#voice_cast_direct_save').on('click', () => directSave());
    renderDirect();
}

/**
 * The strip at the top of the settings window: quick toggles and saved audio.
 * Buttons other extensions register (addQuickAction) are still accepted, but no longer shown here:
 * such an extension has its own entry in the wand menu.
 */
function renderQuickStrip() {
    const $strip = $('#voice_cast_quick_strip');
    if (!$strip.length) return;
    const s = getSettings();
    const items = [
        { id: 'lang', icon: 'fa-language', label: `음성 언어: ${voiceLangLabel()}`, hint: '누를 때마다 화면대로 → 원문 → AI 번역', run: () => cycleVoiceLang() },
        { id: 'inline', icon: 'fa-rocket', label: `바로 듣기: ${s.inlineTags ? '켜짐' : '꺼짐'}`, on: !!s.inlineTags, hint: '기다림 없이 바로 듣기 — 답변을 쓸 때 대본도 같이 만들어요', run: () => setInlineTags(!getSettings().inlineTags) },
        { id: 'sfx', icon: 'fa-bell', label: `효과음: ${s.sfxEnabled ? '켜짐' : '꺼짐'}`, on: !!s.sfxEnabled, hint: '', run: () => setSfx(!getSettings().sfxEnabled) },
        { id: 'saved', icon: 'fa-list', label: '이 채팅 대사 음성', hint: '', run: () => openSavedList() },
        { id: 'all', icon: 'fa-folder-open', label: '모든 대사 음성 · ⭐', hint: '깡통·캐릭터별로 골라 보기', run: () => openAllVoices() },
    ];
    $strip.empty();
    for (const it of items) {
        const $b = $('<div class="vc_btn vc_quick_chip" role="button" tabindex="0"><i class="fa-solid"></i><span></span></div>');
        $b.attr('data-id', it.id).toggleClass('vc_on', it.on === true);
        if (it.hint) $b.attr('title', it.hint);
        $b.find('i').addClass(it.icon || 'fa-bolt');
        $b.find('span').text(it.label);
        $b.on('click keydown', (e) => {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            it.run();
            setTimeout(renderQuickStrip, 0);
        });
        $strip.append($b);
    }
}

async function openQuickMenu() {
    const ctx = SillyTavern.getContext();
    const $box = $('<div class="vc_quick_menu vc_ui"></div>');
    let popup = null;
    const rows = [
        { id: 'lang', icon: 'fa-language', label: () => `음성 언어: ${voiceLangLabel()}`, hint: '누를 때마다 화면대로 → 원문 → AI 번역', run: () => cycleVoiceLang() },
        { id: 'inline', icon: 'fa-rocket', label: () => `기다림 없이 바로 듣기: ${getSettings().inlineTags ? '켜짐' : '꺼짐'}`, hint: '답변을 쓸 때 대본도 같이 만들어요', run: () => setInlineTags(!getSettings().inlineTags) },
        { id: 'sfx', icon: 'fa-bell', label: () => `효과음: ${getSettings().sfxEnabled ? '켜짐' : '꺼짐'}`, hint: '', run: () => setSfx(!getSettings().sfxEnabled) },
        { id: 'settings', icon: 'fa-sliders', label: () => '설정 열기', hint: '', run: () => { popup?.completeCancelled?.(); setTimeout(() => openSettingsWindow(), 50); } },
        { id: 'saved', icon: 'fa-list', label: () => '이 채팅 대사 음성', hint: '', run: () => { popup?.completeCancelled?.(); setTimeout(openSavedList, 50); } },
        { id: 'all', icon: 'fa-folder-open', label: () => '모든 깡통 대사 음성 · ⭐ 즐겨찾기', hint: '깡통·캐릭터별로 골라 보기', run: () => { popup?.completeCancelled?.(); setTimeout(() => openAllVoices(), 50); } },
        // buttons other extensions added (e.g. 📱 폰 열기) — they close this menu and run their own action
        ...[...quickActions.values()].map(a => ({
            id: `ext_${a.id}`, icon: a.icon, label: () => a.label, hint: a.hint,
            run: () => { popup?.completeCancelled?.(); setTimeout(() => { try { a.run(); } catch (e) { console.warn(LOG, 'quick action failed', a.id, e); } }, 50); },
        })),
    ];
    const render = () => {
        $box.empty();
        for (const r of rows) {
            const $r = $(`<div class="vc_quick_row vc_btn" data-id="${r.id}">
                <i class="fa-solid ${r.icon}"></i><span class="vc_quick_label"></span>${r.hint ? '<small class="vc_quick_hint"></small>' : ''}
            </div>`);
            $r.find('.vc_quick_label').text(r.label());
            if (r.hint) $r.find('.vc_quick_hint').text(r.hint);
            $r.on('click', () => { r.run(); render(); });
            $box.append($r);
        }
    };
    render();
    themeProof($box[0]);
    popup = new ctx.Popup($box, ctx.POPUP_TYPE.TEXT, '', { okButton: '닫기', leftAlign: true });
    await popup.show();
}

/** The small block in the Extensions drawer: on/off, stop, and the button that opens the settings window. */
function drawerHtml() {
    return `
    <div id="voice_cast_drawer" class="extension_settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b><svg xmlns="http://www.w3.org/2000/svg" class="vc_title_icon" aria-hidden="true" focusable="false" viewBox="3 0 58 58"><path d="M12 38V29C12 17.95 20.95 9 32 9s20 8.95 20 20v9" fill="none" stroke="#F52D56" stroke-width="6" stroke-linecap="round"/><path d="M32 11C32 3 39 1 46 3c-2 7-7 10-14 8Z" fill="#26B576"/><rect x="6" y="32" width="17" height="23" rx="8.5" fill="#F52D56"/><rect x="41" y="32" width="17" height="23" rx="8.5" fill="#F52D56"/></svg> MultiCast TTS</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label"><input id="voice_cast_enabled_mini" type="checkbox" /><span>사용</span></label>
                <div class="vc_drawer_btns">
                    <div id="voice_cast_open" class="menu_button menu_button_icon"><i class="fa-solid fa-sliders"></i><span>설정 열기</span></div>
                    <div id="voice_cast_stop_mini" class="menu_button menu_button_icon"><i class="fa-solid fa-stop"></i><span>재생 정지</span></div>
                </div>
            </div>
        </div>
    </div>`;
}

/** The settings window (its own overlay on <body>; every control keeps the id it always had). */
function settingsHtml() {
    const modelOptions = MODELS.map(m => `<option value="${m.id}">${m.label}</option>`).join('')
        + '<option value="__custom__">✏️ 직접 입력 (새 모델 ID)</option>';
    return `
    <div id="voice_cast_overlay" class="vc_overlay" data-bl-native-ext-colors hidden>
        <div id="voice_cast_settings" class="vc_panel" role="dialog" aria-modal="true" aria-label="MultiCast TTS 설정" data-bl-native-ext-colors>
            <div class="vc_panel_head">
                <div class="vc_panel_title"><svg xmlns="http://www.w3.org/2000/svg" class="vc_title_icon" aria-hidden="true" focusable="false" viewBox="3 0 58 58"><path d="M12 38V29C12 17.95 20.95 9 32 9s20 8.95 20 20v9" fill="none" stroke="#F52D56" stroke-width="6" stroke-linecap="round"/><path d="M32 11C32 3 39 1 46 3c-2 7-7 10-14 8Z" fill="#26B576"/><rect x="6" y="32" width="17" height="23" rx="8.5" fill="#F52D56"/><rect x="41" y="32" width="17" height="23" rx="8.5" fill="#F52D56"/></svg><span>MultiCast TTS</span></div>
                <span class="vc_badge vc_head_badge" data-badge="start"></span>
                <label class="vc_check vc_sw vc_master"><input id="voice_cast_enabled" type="checkbox" /><span>사용</span></label>
                <div class="vc_panel_close" role="button" tabindex="0" aria-label="설정 닫기" title="닫기"><i class="fa-solid fa-xmark"></i></div>
            </div>
            <div class="vc_panel_bar">
                <div class="vc_listen_mode">
                    <div class="vc_seg" data-select="voice_cast_listening_mode" role="radiogroup" aria-label="듣는 방식">
                        <div class="vc_seg_btn" data-v="manual" role="radio" tabindex="0">👆 눌러서</div>
                        <div class="vc_seg_btn" data-v="auto" role="radio" tabindex="0">▶️ 자동</div>
                        <div class="vc_seg_btn" data-v="read" role="radio" tabindex="0">📖 읽다가</div>
                    </div>
                    <div class="vc_hidden_select"><label for="voice_cast_listening_mode">듣는 방식</label>
                    <select id="voice_cast_listening_mode" class="vc_field">
                        <option value="manual">눌러서 듣기</option>
                        <option value="auto">새 답변 자동으로 듣기</option>
                        <option value="read">읽다가 대사만 듣기</option>
                    </select>
                    </div>
                </div>
                <div class="vc_quick_grid">
                    <div id="voice_cast_stop" class="vc_btn" title="현재 재생과 그 재생의 대기열을 멈춰요"><i class="fa-solid fa-stop"></i><span>재생 정지</span></div>
                    <button type="button" id="voice_cast_generation_toggle" class="vc_btn" title="미리 만들기를 포함한 새 생성을 막아요. 지금 듣는 대사는 끝까지 재생해요.">음성 생성 중지</button>
                    <div id="voice_cast_show_script" class="vc_btn"><i class="fa-solid fa-scroll"></i><span>마지막 대본</span></div>
                </div>
                <div id="voice_cast_quick_strip" class="vc_quick_strip" role="toolbar" aria-label="빠른 메뉴"></div>
                <div id="voice_cast_listening_hint" class="vc_hint"></div>
                <div id="voice_cast_generation_status" class="vc_hint" role="status" aria-live="polite"></div>
            </div>
            <div class="vc_panel_main">
                <div class="vc_tabs" role="tablist" aria-label="설정 분류">
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="start"><span class="vc_tab_name">🔑 시작하기</span><span class="vc_badge" data-badge="start"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="cast"><span class="vc_tab_name">🎭 목소리 · 캐스트</span><span class="vc_badge" data-badge="cast"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="play"><span class="vc_tab_name">🎧 듣기</span><span class="vc_badge" data-badge="play"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="acting"><span class="vc_tab_name">🧠 대사 분류</span><span class="vc_badge" data-badge="acting"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="perform"><span class="vc_tab_name">🎬 연기</span><span class="vc_badge" data-badge="perform"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="sfx"><span class="vc_tab_name">🔔 효과음</span><span class="vc_badge" data-badge="sfx"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="bgm"><span class="vc_tab_name">🎵 배경음악</span><span class="vc_badge" data-badge="bgm"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="direct"><span class="vc_tab_name">🎙️ 대사 스튜디오</span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="song"><span class="vc_tab_name">🎤 노래 공장</span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="view"><span class="vc_tab_name">🎨 화면</span><span class="vc_badge" data-badge="view"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="store"><span class="vc_tab_name">💾 저장 · 백업</span><span class="vc_badge" data-badge="store"></span></div>
                    <div class="vc_tab" role="tab" tabindex="0" data-tab="advanced"><span class="vc_tab_name">⚙️ 고급</span></div>
                </div>
                <div class="vc_pages">
                <section class="vc_page" data-group="start" role="tabpanel" hidden>
                    <div class="vc_page_title">🔑 시작하기</div>
                    <div class="vc_group_body">
                <div class="vc_row">
                    <div id="voice_cast_key" class="vc_btn manage-api-keys" data-key="api_key_elevenlabs" title="실리태번 비밀 저장소에 키를 저장해요 (기본 TTS와 공유)">
                        <i class="fa-solid fa-key"></i><span>ElevenLabs API 키 설정</span>
                    </div>
                    <div id="voice_cast_check" class="vc_btn" title="키가 저장돼 있고 일레븐랩스가 받아주는지 확인해요 (크레딧 안 씀)"><i class="fa-solid fa-plug-circle-check"></i><span>연결 확인</span></div>
                </div>
                <div id="voice_cast_conn_status" class="vc_conn_status"></div>
                <div class="vc_hint">키는 실리태번 서버의 비밀 저장소에 저장돼요. 기본 TTS 확장은 꺼둬도 괜찮아요.</div>
                <div class="vc_row">
                    <a class="vc_btn" href="${ELEVENLABS_HISTORY_URL}" target="_blank" rel="noopener noreferrer" title="일레븐랩스 생성 기록(History)을 새 탭에서 열어요">
                        <i class="fa-solid fa-clock-rotate-left"></i><span>일레븐랩스 기록 열기</span>
                    </a>
                    <a class="vc_btn" href="https://elevenlabs.io/app/developers/api-keys" target="_blank" rel="noopener noreferrer" title="API 키 관리 페이지">
                        <i class="fa-solid fa-up-right-from-square"></i><span>API 키 페이지</span>
                    </a>
                </div>
                <div class="vc_hint">개인 요금제는 로깅을 끌 수 없어서, 기록은 History에서 직접 지워야 해요. MultiCast TTS에 저장된 음성은 지워도 그대로 남아요.</div>
                <label for="voice_cast_model">모델</label>
                <select id="voice_cast_model" class="vc_field">${modelOptions}</select>
                <div id="voice_cast_custom_model_block" style="display:none">
                    <input id="voice_cast_custom_model" type="text" class="vc_field" placeholder="예: eleven_v5" />
                    <div class="vc_hint">일레븐랩스 문서에 나온 model_id를 그대로 적으면 돼요. 새 모델은 태그 지원으로 간주해요 (아래 체크박스로 끌 수 있어요).</div>
                </div>
                <div class="vc_section_title">🧪 다른 음성 서비스 <span class="vc_beta">실험</span></div>
                <div class="vc_hint">일레븐랩스 대신, 또는 같이 쓸 수 있어요. 켜고 목소리 목록을 불러오면 캐스트의 목소리 칸에 같이 나와요. 캐릭터마다 다른 서비스를 섞어도 돼요. 효과음을 만드는 건 일레븐랩스 목소리로만 돼요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_gemini_on" type="checkbox" /><span>Google Gemini TTS 쓰기</span></label>
                <div id="voice_cast_gemini_block" style="display:none">
                    <label for="voice_cast_gemini_api">어떤 키로 쓸까요</label>
                    <select id="voice_cast_gemini_api" class="vc_field">
                        <option value="makersuite">Google AI Studio 키</option>
                        <option value="vertexai">Vertex AI (실리태번 채팅 연결의 Vertex 설정 그대로)</option>
                    </select>
                    <div class="vc_row">
                        <div class="vc_btn manage-api-keys vc_gemini_key_ais" data-key="api_key_makersuite" title="실리태번 비밀 저장소의 Google AI Studio 키 (채팅용 키와 같이 써요)"><i class="fa-solid fa-key"></i><span>Google AI Studio 키 설정</span></div>
                        <div class="vc_btn manage-api-keys vc_gemini_key_vtx" data-key="api_key_vertexai" title="실리태번 비밀 저장소의 Vertex AI 키 (Express 모드용)"><i class="fa-solid fa-key"></i><span>Vertex AI 키 설정</span></div>
                    </div>
                    <div class="vc_hint vc_sub vc_gemini_vtx_hint">Vertex는 실리태번 API 연결(채팅 완성 → Google Vertex AI)에 적어둔 인증 방식·지역·프로젝트를 그대로 써요. 서비스 계정 방식이면 거기서 넣은 JSON을 써요. 지역에 따라 TTS 모델이 없을 수 있어서, 안 되면 지역을 global이나 us-central1로 바꿔 보세요.</div>
                    <label for="voice_cast_gemini_model">Gemini 모델 이름</label>
                    <input id="voice_cast_gemini_model" type="text" class="vc_field" list="voice_cast_gemini_models" placeholder="gemini-3.8-flash-tts" spellcheck="false" autocapitalize="off" autocomplete="off" />
                    <datalist id="voice_cast_gemini_models"><option value="gemini-3.8-flash-tts"></option><option value="gemini-3.8-flash-lite-tts"></option></datalist>
                    <div class="vc_hint">Google 문서에 나온 모델 이름을 그대로 적어요. 새 모델이 나오면 이름만 바꾸면 돼요. 감정 태그는 "이렇게 말해" 식의 지시로 바꿔서 보내요. 음성은 wav로 와서 저장 용량을 더 써요.</div>
                </div>
                <label class="vc_check vc_sw"><input id="voice_cast_minimax_on" type="checkbox" /><span>MiniMax 쓰기</span></label>
                <div id="voice_cast_minimax_block" style="display:none">
                    <div class="vc_row">
                        <div class="vc_btn manage-api-keys" data-key="api_key_minimax" title="실리태번 비밀 저장소의 MiniMax 키"><i class="fa-solid fa-key"></i><span>MiniMax 키 설정</span></div>
                    </div>
                    <label for="voice_cast_minimax_model">MiniMax 모델 이름</label>
                    <input id="voice_cast_minimax_model" type="text" class="vc_field" placeholder="speech-02-hd" spellcheck="false" autocapitalize="off" autocomplete="off" />
                    <label for="voice_cast_minimax_host">MiniMax 서버</label>
                    <select id="voice_cast_minimax_host" class="vc_field">
                        <option value="https://api.minimax.io">api.minimax.io (국제)</option>
                        <option value="https://api.minimaxi.com">api.minimaxi.com (중국)</option>
                    </select>
                    <label for="voice_cast_minimax_voices">MiniMax 목소리 ID (한 줄에 하나)</label>
                    <textarea id="voice_cast_minimax_voices" class="vc_field" rows="3" placeholder="서하=여기에_목소리_ID" spellcheck="false"></textarea>
                    <div class="vc_hint">MiniMax는 목소리 목록을 불러올 수 없어서 쓸 목소리 ID를 직접 적어요. "이름=ID"로 적으면 이름으로 보여요. 이 경로로는 감정 태그가 전달되지 않아요.</div>
                </div>
                <label class="vc_check vc_sw"><input id="voice_cast_fish_on" type="checkbox" /><span>Fish Audio 쓰기</span></label>
                <div id="voice_cast_fish_block" style="display:none">
                    <div class="vc_hint" id="voice_cast_fish_status"></div>
                    <label for="voice_cast_fish_key">Fish Audio API 키</label>
                    <div class="vc_row">
                        <input id="voice_cast_fish_key" type="password" class="vc_field" placeholder="fish.audio → API Keys에서 만든 키" autocomplete="new-password" spellcheck="false" autocapitalize="off" style="flex:1 1 160px" />
                        <div class="vc_btn" id="voice_cast_fish_key_save"><i class="fa-solid fa-key"></i><span>저장</span></div>
                        <div class="vc_btn" id="voice_cast_fish_key_clear" title="저장된 Fish Audio 키 지우기"><i class="fa-solid fa-trash"></i></div>
                    </div>
                    <div class="vc_hint vc_sub">키는 저장을 누를 때 한 번만 실리태번 서버로 보내져서 서버의 키 저장소에 보관돼요. 이 화면이나 브라우저에는 남지 않아요.</div>
                    <label for="voice_cast_fish_model">Fish Audio 모델</label>
                    <select id="voice_cast_fish_model" class="vc_field">
                        <option value="drama-3">drama-3 · 기본 · 연기용 (유료, 제일 비쌈)</option>
                        <option value="s3-pro">s3-pro · 또박또박 정확한 발음 (유료)</option>
                        <option value="s3-pro-free">s3-pro-free · 무료 시험용</option>
                        <option value="s2.1-pro">s2.1-pro · 이전 세대 (유료)</option>
                        <option value="__custom__">✏️ 직접 입력</option>
                    </select>
                    <input id="voice_cast_fish_model_custom" type="text" class="vc_field" placeholder="Fish Audio 문서의 모델 이름" spellcheck="false" autocapitalize="off" autocomplete="off" style="display:none" />
                    <div class="vc_hint vc_sub">연기는 drama-3가 제일 좋아서 기본이에요. 유료 모델은 Fish Audio에 API 크레딧을 충전해야 하고, 충전 전에는 s3-pro-free(무료 한도 안에서 쓰는 시험용)만 돼요. 요금은 Fish Audio 쪽에서 글자 수(바이트)로 계산하고, 한글은 한 글자가 3바이트예요.</div>
                    <label for="voice_cast_fish_latency">품질 · 속도</label>
                    <select id="voice_cast_fish_latency" class="vc_field">
                        <option value="normal">품질 우선 (추천)</option>
                        <option value="balanced">균형</option>
                        <option value="low">속도 우선 (무료 모델에선 균형으로 바뀌어요)</option>
                    </select>
                    <label for="voice_cast_fish_voices">공개 목소리 추가 (한 줄에 하나)</label>
                    <textarea id="voice_cast_fish_voices" class="vc_field" rows="3" placeholder="서하=여기에_목소리_ID" spellcheck="false"></textarea>
                    <div class="vc_hint vc_sub">내가 Fish Audio에서 직접 만들거나 복제한 목소리는 키를 저장하면 자동으로 불러와요 (아직 만든 게 없으면 아무것도 안 나와요). 남이 공개한 목소리는 여기에 "이름=ID"로 적거나 아래에서 찾아서 추가해요. fish.audio 목소리 페이지 주소를 통째로 붙여도 돼요.</div>
                    <div class="vc_row">
                        <input id="voice_cast_fish_search" type="text" class="vc_field" placeholder="공개 목소리 찾기 (이름)" style="flex:1 1 160px" />
                        <div class="vc_btn" id="voice_cast_fish_search_go"><i class="fa-solid fa-magnifying-glass"></i><span>찾기</span></div>
                    </div>
                    <div id="voice_cast_fish_results" class="vc_fish_results"></div>
                    <div class="vc_hint">Fish Audio는 MultiCast Sound 플러그인(1.3.0 이상)이 있어야 써요. 감정 태그는 일레븐랩스 v4처럼 [대괄호]로 대사 앞과 중간에 들어가요. 효과음은 지금처럼 일레븐랩스나 내장 효과음으로 나오고, 캐릭터가 직접 내는 숨소리 같은 소리는 그 캐릭터의 Fish 목소리가 연기해요.</div>
                </div>
                
                    </div>
                </section>
                <section class="vc_page" data-group="cast" role="tabpanel" hidden>
                    <div class="vc_page_title">🎭 목소리 · 캐스트</div>
                    <div class="vc_group_body">
                <div class="vc_section_title">🗣️ 기본 목소리</div>
                <div class="vc_row">
                    <div id="voice_cast_load_voices" class="vc_btn"><i class="fa-solid fa-rotate"></i><span>목소리 목록 불러오기</span></div>
                </div>
                <div class="vc_voice_pick" title="일레븐랩스 샘플이라 크레딧이 안 들어요">
                    <span>🎧</span>
                    <select id="voice_cast_preview_voice" class="vc_field"></select>
                </div>
                <label for="voice_cast_male_voice">남자</label>
                <select id="voice_cast_male_voice" class="vc_field"></select>
                <label for="voice_cast_female_voice">여자</label>
                <select id="voice_cast_female_voice" class="vc_field"></select>
                <label for="voice_cast_unknown_voice">성별 모름 (비우면 남자 목소리)</label>
                <select id="voice_cast_unknown_voice" class="vc_field"></select>
                <div id="voice_cast_bot_cast_block">
                    <div id="voice_cast_bot_cast_title" class="vc_section_title">🎭 이 깡통 캐스트</div>
                    <div class="vc_hint">이 깡통 채팅방에서만 쓰는 목소리예요. 새 채팅을 열어도 그대로 유지돼요. 캐릭터와 페르소나 이름은 처음 한 번 자동으로 추가되고, 고치거나 지워도 다시 생기지 않아요.</div>
                    <div id="voice_cast_bot_cast_list"></div>
                    <div class="vc_btn vc_cast_add" data-scope="bot"><i class="fa-solid fa-plus"></i><span>캐릭터 추가</span></div>
                </div>
                <div id="voice_cast_no_bot" class="vc_hint" style="display:none">채팅을 열면 그 깡통 전용 캐스트가 여기 나와요.</div>

                <div class="vc_section_title">🌐 공통 캐스트 (모든 깡통)</div>
                <div class="vc_hint">어느 깡통에서나 같은 목소리를 쓸 캐릭터예요 (예: 내 페르소나는 {{user}}). 이름이 겹치면 이 깡통 캐스트가 우선이에요.</div>
                <div id="voice_cast_cast_list"></div>
                <div class="vc_btn vc_cast_add" data-scope="global"><i class="fa-solid fa-plus"></i><span>캐릭터 추가</span></div>
                    </div>
                </section>
                <section class="vc_page" data-group="play" role="tabpanel" hidden>
                    <div class="vc_page_title">🎧 듣기</div>
                    <div class="vc_group_body">
                <label class="vc_check vc_sw"><input id="voice_cast_line_btns" type="checkbox" /><span>대사 옆에 ▶ 버튼 보이기</span></label>
                    <div class="vc_hint vc_sub">대본이 준비된 대사마다 ▶가 생겨요. 꽉 찬 ▶는 바로 재생, 빈 ▶는 누를 때 그 줄만 만들어요. '읽다가 대사만 듣기'에서는 끄더라도 보여요 (꾹 눌러서 듣기를 켜면 숨겨져요). 이어듣기를 켜면 ▶부터 쭉 이어서 들어요.</div>
                    <label class="vc_check vc_sw"><input id="voice_cast_hold" type="checkbox" /><span>대사 꾹 눌러서 듣기</span></label>
                    <div class="vc_hint vc_sub">대사를 0.5초 누르고 있으면 그 줄을 들어요. 짧게 탭하는 건 번역기(원문 보기)에 그대로 양보해요. ▶ 버튼을 끄고 이것만 써도 돼요 (그럼 '읽다가 대사만 듣기'에서도 ▶가 안 떠요).</div>
                    <div id="voice_cast_precreate_options">
                        <label class="vc_check vc_sw"><input id="voice_cast_precreate" type="checkbox" /><span>새 답변 음성을 미리 만들어두기</span></label>
                        <div class="vc_hint vc_sub">누르면 바로 들을 수 있지만, 듣지 않은 대사도 생성 크레딧을 써요.</div>
                    </div>
                <label class="vc_check vc_sw"><input id="voice_cast_continue" type="checkbox" /><span>이어 듣기</span></label>
                <div class="vc_hint vc_sub">메시지가 끝나면 다음 메시지로 자동으로 넘어가요</div>
                <div class="vc_row">
                    <label for="voice_cast_continue_mode">이어 들을 메시지</label>
                    <select id="voice_cast_continue_mode" class="vc_field" style="width:auto">
                        <option value="saved">이미 만든 음성만 (크레딧 X)</option>
                        <option value="all">전부 (없으면 새로 만들기 · 크레딧 O)</option>
                    </select>
                </div>
                <div class="vc_hint">⏮ ⏭는 메시지 끝에서 누르면 이전/다음 메시지로 넘어가요. 이미 만든 음성이 있는 메시지로만 넘어가서 크레딧을 안 써요 (깡통 · 유저 메시지 모두).</div>
                <label class="vc_check vc_sw"><input id="voice_cast_skip_hidden" type="checkbox" /><span>👁 숨긴 메시지는 건너뛰기</span></label>
                <div class="vc_hint vc_sub">AI한테 안 보이게 숨긴 메시지도 기본으로 읽어요. 켜면 숨긴 메시지는 읽지도 분류하지도 않고 이어 듣기에서도 건너뛰어요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_step" type="checkbox" /><span>한 줄씩 듣기</span></label>
                <div class="vc_hint vc_sub">대사 하나 끝날 때마다 멈추고 ⏭를 기다려요 · 플레이어 '1' 버튼과 같아요</div>
                <label class="vc_check vc_sw"><input id="voice_cast_listen_on" type="checkbox" /><span>🎯 특정 캐릭터만 듣기</span></label>
                <div class="vc_hint vc_sub">이 깡통에서만 · 체크 안 한 캐릭터는 건너뛰고 크레딧도 안 써요</div>
                <div id="voice_cast_listen_list" class="vc_listen_list" style="display:none"></div>
                <div class="vc_section_title">소리</div>
                <label>볼륨: <span id="voice_cast_volume_val"></span></label>
                <input id="voice_cast_volume" type="range" min="0" max="1" step="0.05" />
                <label class="vc_check vc_sw"><input id="voice_cast_normalize" type="checkbox" /><span>목소리 크기 자동 맞춤</span></label>
                <div class="vc_hint vc_sub">유독 크게 나오는 목소리를 다른 목소리에 맞춰 줄여요. 새로 만드는 음성을 들으면서 목소리마다 평균 크기를 재고, 두 목소리 이상 쌓이면 맞추기 시작해요. 속삭임·고함 같은 연기 차이는 그대로예요. <a href="#" id="voice_cast_normalize_reset">측정값 지우기</a></div>
                <label>재생 속도: <span id="voice_cast_rate_val"></span></label>
                <input id="voice_cast_rate" type="range" min="0.7" max="1.5" step="0.05" />
                <div class="vc_row vc_pause_row">
                    <label>🌬️ 호흡 (대사 사이 쉼)</label>
                    <div class="vc_btn vc_pause_preset" data-preset="off">바로</div>
                    <div class="vc_btn vc_pause_preset" data-preset="natural">자연스럽게</div>
                    <div class="vc_btn vc_pause_preset" data-preset="slow">여유 있게</div>
                </div>
                <div class="vc_pause_sliders">
                    <label>같은 사람 다음 줄: <span id="voice_cast_pause_same_val"></span></label>
                    <input id="voice_cast_pause_same" type="range" min="0" max="1500" step="50" />
                    <label>말하는 사람이 바뀔 때: <span id="voice_cast_pause_change_val"></span></label>
                    <input id="voice_cast_pause_change" type="range" min="0" max="2500" step="50" />
                    <label>사이 지문만큼 더 쉬기: <span id="voice_cast_pause_narr_val"></span></label>
                    <input id="voice_cast_pause_narr" type="range" min="0" max="3" step="0.1" />
                    <label>다음 메시지로 넘어갈 때: <span id="voice_cast_pause_between_val"></span></label>
                    <input id="voice_cast_pause_between" type="range" min="0" max="4000" step="100" />
                </div>
                <div class="vc_hint">대사 사이에 쉬는 시간을 직접 맞춰요. '사이 지문만큼'은 두 대사 사이 지문이 길수록 더 쉬어요 (100% = 지문을 읽는 시간쯤).</div>
                    </div>
                </section>
                <section class="vc_page" data-group="acting" role="tabpanel" hidden>
                    <div class="vc_page_title">🧠 대사 분류</div>
                    <div class="vc_group_body">
                <div class="vc_section_title">🧠 대사 분류 AI</div>
                <div class="vc_hint">비워두면 지금 연결된 메인 API를 써요. 싼 모델 프로필을 따로 골라두는 걸 추천!</div>
                <select id="voice_cast_profile" class="vc_field"></select>
                <div class="vc_lbl">분류 방식</div>
                <div class="vc_seg" id="voice_cast_mode_seg" role="radiogroup" aria-label="분류 방식">
                    <div class="vc_seg_btn" data-v="full" role="radio" tabindex="0">전체</div>
                    <div class="vc_seg_btn" data-v="fast" role="radio" tabindex="0">⚡ 빠른</div>
                    <div class="vc_seg_btn" data-v="inline" role="radio" tabindex="0">🚀 바로 듣기</div>
                    <div class="vc_seg_btn" data-v="solo" role="radio" tabindex="0">👤 1인</div>
                </div>
                <div id="voice_cast_mode_hint" class="vc_hint vc_sub vc_mode_hint"></div>
                <div class="vc_mode_hidden" hidden>
                <label class="vc_check"><input id="voice_cast_solo" type="checkbox" /><span id="voice_cast_solo_label">이 깡통은 1인 모드</span></label>
                <div class="vc_hint vc_sub">👤 AI 분류 없이 따옴표 대사를 전부 이 깡통 목소리로 바로 읽어요 (내 메시지는 내 목소리). 기다림·비용 0. 감정 태그와 효과음은 빠지고, 조연 대사도 깡통 목소리로 나와요. 깡통마다 따로 기억해요.</div>
                <label class="vc_check"><input id="voice_cast_inline" type="checkbox" /><span>🚀 기다림 없이 바로 듣기</span></label>
                <div class="vc_hint vc_sub">분류 대기 없이 바로 재생돼요. 대신 RP 모델이 태그를 같이 써서 답장마다 토큰이 조금 늘어요.</div>
                <div class="vc_hint vc_sub">태그는 화면에 안 보이고 대본을 만든 뒤 지워져요. 모델이 빼먹은 대사만 빠른 분류로 메워요. 켠 뒤 새로 받는 답변부터 적용되고, 답변이 이상해지면 꺼주세요.</div>
                
                <label class="vc_check"><input id="voice_cast_fast" type="checkbox" /><span>⚡ 빠른 분류</span></label>
                <div class="vc_hint vc_sub">따옴표 대사를 확장이 먼저 뽑고, AI는 누가·어떤 감정인지만 짧게 답해요. 훨씬 빨라요. 속마음 읽기를 켜면 *별표* 구간도 AI가 속마음인지 지문인지 골라요. 따옴표·별표가 없거나 'AI 번역해서 읽기'를 켜면 원래 방식으로 해요.</div>
                </div>
                <div id="voice_cast_inline_stats" class="vc_hint vc_sub"></div>
                <div class="vc_row">
                    <label for="voice_cast_voice_lang">🌐 음성 언어</label>
                    <select id="voice_cast_voice_lang" class="vc_field" style="width:auto">
                        <option value="display">화면에 보이는 대로 (번역본 우선)</option>
                        <option value="original">원문 그대로 (번역 무시)</option>
                        <option value="translate">AI가 번역해서 읽기</option>
                    </select>
                </div>
                <div id="voice_cast_translate_block" class="vc_row" style="display:none">
                    <label for="voice_cast_translate_pick">번역할 언어</label>
                    <select id="voice_cast_translate_pick" class="vc_field" style="width:auto">
                        <option value="English">English · 영어</option>
                        <option value="Japanese">Japanese · 일본어</option>
                        <option value="Korean">Korean · 한국어</option>
                        <option value="Chinese">Chinese · 중국어</option>
                        <option value="French">French · 프랑스어</option>
                        <option value="Spanish">Spanish · 스페인어</option>
                        <option value="German">German · 독일어</option>
                        <option value="__custom__">✏️ 직접 입력</option>
                    </select>
                    <input id="voice_cast_translate_to" type="text" class="vc_field" style="width:140px; display:none" placeholder="예: Italian" />
                </div>
                <div class="vc_hint">원문/번역은 메시지마다 따로 저장돼서 왔다 갔다 해도 다시 만들지 않아요. 요술봉(🪄) 메뉴에서도 바로 바꿀 수 있어요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_thoughts" type="checkbox" /><span>속마음(*별표*)도 읽기</span></label>
                    </div>
                </section>
                <section class="vc_page" data-group="perform" role="tabpanel" hidden>
                    <div class="vc_page_title">🎬 연기</div>
                    <div class="vc_group_body">
                <div class="vc_row">
                    <label for="voice_cast_emotion">🎭 감정 연기 강도</label>
                    <select id="voice_cast_emotion" class="vc_field" style="width:auto">
                        <option value="subtle">은은하게</option>
                        <option value="natural">자연스럽게 (기본)</option>
                        <option value="strong">과감하게</option>
                    </select>
                </div>
                <div class="vc_hint">감정 폭을 따로 안 정한 캐릭터의 기본값이에요 (은은하게 2 · 자연스럽게 3 · 과감하게 5). 캐릭터마다 성격·감정 폭은 캐스트 줄의 🎚에서 정해요. 새로 분류하는 대사부터 적용돼요.</div>
                <label for="voice_cast_extra">추가 지시 (선택, 영어 권장)</label>
                <textarea id="voice_cast_extra" class="vc_field" rows="2" placeholder="e.g. Lines in 「」 are phone calls."></textarea>
                <label class="vc_check vc_sw"><input id="voice_cast_use_tags" type="checkbox" /><span>감정 태그로 연기시키기</span></label>
                <div class="vc_hint vc_sub">[angry] 같은 태그 · v3/v4 전용</div>
                <label class="vc_check vc_sw"><input id="voice_cast_v4_tags" type="checkbox" /><span>v4 방식으로 태그 묶기</span></label>
                <div class="vc_hint vc_sub">v4 · v4 Turbo에서만 써요. 한 대사의 연기 지시를 [soft-spoken, anxious, whispering]처럼 한 괄호에 묶고, 깡통이 "감정 + 말하는 방식"까지 골라요. 새로 만드는 음성부터 적용. 연기가 어색해지면 꺼 보세요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_sentence_tags" type="checkbox" /><span>문장마다 연기 바꾸기 <span class="vc_beta">실험</span></span></label>
                <div class="vc_hint vc_sub">긴 대사 안에서 감정이 확 바뀌는 문장 앞에 태그를 하나 더 넣어요. 그래서 한 대사가 처음부터 끝까지 한 톤으로만 읽히지 않아요. ⚡ 빠른 분류로 새로 분류하는 메시지부터 적용되고, 이미 만든 음성은 그대로예요. 태그를 읽는 일레븐랩스 모델(v3 · v4)과 Fish Audio 목소리에서 돼요. 연기가 과하거나 목소리가 튀면 꺼 주세요.</div>
                <div class="vc_row">
                    <label for="voice_cast_thought_tag">속마음에 붙일 태그</label>
                    <input id="voice_cast_thought_tag" type="text" class="vc_field" style="width:120px" placeholder="whispering" />
                </div>
                <label>Stability: <span id="voice_cast_stability_val"></span></label>
                <input id="voice_cast_stability" type="range" min="0" max="1" step="0.05" />
                <label>Similarity: <span id="voice_cast_similarity_val"></span></label>
                <input id="voice_cast_similarity" type="range" min="0" max="1" step="0.05" />
                    </div>
                </section>
                <section class="vc_page" data-group="sfx" role="tabpanel" hidden>
                    <div class="vc_page_title">🔔 효과음</div>
                    <div class="vc_group_body">
                <label class="vc_check vc_sw"><input id="voice_cast_sfx" type="checkbox" /><span>효과음 넣기</span></label>
                <div class="vc_hint vc_sub">지문의 문 쾅, 발소리 같은 소리를 대본에 따로 한 줄로 넣어요</div>
                <div class="vc_hint">지문에 적힌 횟수 · 세기 · 길이를 따라가고, 비 같은 배경 소리는 다음 메시지까지 이어져요. 🔁 반복 소리는 장면이 끝나는 자리에서 꺼져요(대본의 🔇 반복 끄기 줄).</div>
                <label class="vc_check vc_sw"><input id="voice_cast_sfx_overlay" type="checkbox" /><span>효과음을 대사랑 겹쳐서 재생</span></label>
                <div class="vc_hint vc_sub">효과음이 따로 차례를 기다리지 않고 대사 밑에 깔려요</div>
                <label class="vc_check vc_sw"><input id="voice_cast_sfx_adult" type="checkbox" /><span>🔞 성인 장면 효과음도 넣기</span></label>
                <div class="vc_hint vc_sub">키스·젖은 소리·살 부딪히는 소리 같은 것도 효과음 줄로 넣어요. 소리 파일은 아래 '내 효과음'에 직접 넣고 영어 단어(kiss, wet, slap, slurp …)를 붙인 뒤 🔞 버튼을 켜주세요. 🔞 켠 소리는 이 옵션이 켜져 있을 때만 나와요. 한 메시지에 최대 8개까지 넣어요. 분류 AI나 ElevenLabs가 거절하면 안 나올 수 있어요.</div>
                <label for="voice_cast_sfx_block">🚫 차단한 소리</label>
                <textarea id="voice_cast_sfx_block" class="vc_field" rows="2" placeholder="예: sheets rustle"></textarea>
                <div class="vc_hint vc_sub">여기 적은 이름의 소리는 재생도 생성도 안 해요. 영어로 한 줄에 하나씩(또는 쉼표로) 적어요. "rustle"이라고 적으면 이름에 rustle이 들어간 소리가 전부 빠져요. 📜 대본의 효과음 줄에서 🚫를 눌러도 여기에 들어가요. 차단을 풀려면 여기서 그 줄을 지우면 돼요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_sfx_local" type="checkbox" /><span>내장 효과음 파일 먼저 쓰기</span></label>
                <div class="vc_hint vc_sub">문, 발소리, 총소리, 천둥, 비, 전화벨 등 54개 소리가 들어 있어요. 크레딧을 안 쓰고 어느 모델에서나 나와요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_sfx_generate" type="checkbox" /><span>없는 소리는 ElevenLabs로 만들기</span></label>
                <div class="vc_hint vc_sub">끄면 파일이 있는 소리만 나와요. 엉뚱한 소리가 나거나 크레딧이 아까울 때 꺼두세요.</div>
                <div class="vc_hint">내장 소리에 맞는 게 없으면 ElevenLabs [태그]로 만들어요. 이건 Eleven v3 / v4 / v4 Turbo처럼 [태그]를 아는 모델에서만 나와요. 효과음은 대사와 섞지 않고 대본에 🔔 효과음 줄로 따로 들어가서, 편집기에서 고치거나 지울 수 있어요. 켠 뒤 새로 분류하는 메시지부터 들어가요.</div>
                <div class="vc_row">
                    <label>🧩 효과음 모델 (서버 플러그인 · 선택)</label>
                    <div id="voice_cast_sfxgen_check" class="vc_btn" title="MultiCast Sound 플러그인이 깔려 있는지 확인해요"><i class="fa-solid fa-plug"></i><span>연결 확인</span></div>
                </div>
                <div id="voice_cast_sfxgen_status" class="vc_hint vc_sub"></div>
                <div id="voice_cast_sfxgen_block" style="display:none">
                    <label class="vc_check vc_sw"><input id="voice_cast_sfx_engine" type="checkbox" /><span>없는 소리를 효과음 모델로 만들기</span></label>
                    <div class="vc_hint vc_sub">목소리가 흉내 내는 대신 ElevenLabs 효과음 모델이 소리를 만들어요. 한 번 만든 소리는 저장해 두고 다시 써요.</div>
                    <div class="vc_row">
                        <label for="voice_cast_sfxgen_seconds">만들 소리 길이</label>
                        <select id="voice_cast_sfxgen_seconds" class="vc_field" style="width:auto">
                            <option value="1">1초 (약 11 크레딧)</option>
                            <option value="2">2초 (약 22 크레딧)</option>
                            <option value="3">3초 (약 33 크레딧)</option>
                            <option value="5">5초 (약 55 크레딧)</option>
                            <option value="8">8초 (약 88 크레딧)</option>
                            <option value="0">알아서 (약 100 크레딧)</option>
                        </select>
                    </div>
                    <div class="vc_hint vc_sub">길이를 정하면 초당으로 계산돼서 싸요. 소리가 잘리면 늘려 보세요. 배경으로 깔리는 소리는 따로 12초로 만들어요.</div>
                </div>
                <div class="vc_custom_sfx">
                    <div class="vc_row vc_custom_sfx_head" style="flex-wrap:wrap;gap:4px">
                        <div class="vc_custom_sfx_toggle" role="button" tabindex="0" aria-expanded="false" title="눌러서 목록을 펴거나 접어요"><i class="fa-solid fa-chevron-right"></i><b>🎧 내 효과음</b><span class="vc_custom_sfx_count"></span></div>
                        <div style="display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end">
                            <div id="voice_cast_custom_sfx_add" class="vc_btn" title="내 기기의 소리 파일을 추가해요"><i class="fa-solid fa-plus"></i><span>파일 추가</span></div>
                            <div id="voice_cast_custom_sfx_import" class="vc_btn" title="효과음 팩 파일(.json)을 불러와요 — 소리·단어·🔞 설정이 한 번에 들어가요"><i class="fa-solid fa-file-import"></i><span>팩 불러오기</span></div>
                            <div id="voice_cast_custom_sfx_export" class="vc_btn" title="내 효과음 전부를 묶음째로 파일 하나에 저장해요 — 다른 기기에서 불러오기로 옮길 수 있어요. 팩 하나만 내보내려면 그 묶음 줄의 내보내기를 눌러요"><i class="fa-solid fa-file-export"></i><span>팩 내보내기</span></div>
                        </div>
                        <input id="voice_cast_custom_sfx_file" type="file" accept="audio/*" multiple hidden />
                        <input id="voice_cast_custom_sfx_pack" type="file" accept=".json,application/json" hidden />
                    </div>
                    <div class="vc_hint">내장 소리보다 먼저 써요. 오른쪽 칸에 이 소리가 나올 <b>영어 단어</b>를 쉼표로 적어주세요 (예: phone ring, ringtone). 🔞를 켜면 성인 효과음이 켜져 있을 때만 나오고, 🔁를 켜면 그 메시지 대사가 끝날 때까지 작게 반복돼요. 아랫줄에서 <b>누구 소리</b>인지(숨소리처럼 사람마다 달라야 하는 소리, 깡통마다 따로), 대사와 <b>겹칠지 차례로 나올지</b>를 소리마다 정할 수 있어요. 파일은 이 브라우저에만 저장돼요. 다른 기기(폰 등)로 옮길 땐 <b>팩 내보내기</b>로 파일 하나를 만들어서 거기서 <b>팩 불러오기</b> 하면 소리·단어·🔞 설정이 한 번에 들어가요.</div>
                    <input id="voice_cast_custom_sfx_search" type="search" class="vc_field vc_custom_sfx_search" placeholder="🔍 이름이나 영어 단어로 찾기" />
                    <div id="voice_cast_custom_sfx_list" class="vc_custom_sfx_list"></div>
                </div>
                <label for="voice_cast_sfx_voice">효과음에 쓸 목소리 (비우면 '성별 모름' 목소리)</label>
                <select id="voice_cast_sfx_voice" class="vc_field"></select>
                    </div>
                </section>
                <section class="vc_page" data-group="bgm" role="tabpanel" hidden>
                    <div class="vc_page_title">🎵 배경음악</div>
                    <div class="vc_group_body">
                <label class="vc_check vc_sw"><input id="voice_cast_bgm" type="checkbox" /><span>장면에 맞춰 배경음악 깔기</span></label>
                <div class="vc_hint vc_sub">아래 목록에서 장면 분위기에 맞는 음악을 깡통이 하나 골라서 대사 밑에 깔아요.</div>
                <div class="vc_hint vc_sub">한 번에 한 곡만 나오고, 분위기가 바뀌면 다른 곡으로 넘어가요. 새로 분류하는 메시지부터 적용돼요.</div>
                <label class="vc_check vc_sw"><input id="voice_cast_bgm_auto" type="checkbox" /><span>어울리는 음악이 없으면 새로 만들기</span></label>
                <div id="voice_cast_bgm_auto_hint" class="vc_hint vc_sub"></div>
                <div class="vc_row" id="voice_cast_bgm_auto_row">
                    <label for="voice_cast_bgm_seconds">새로 만들 길이 · 하루 최대</label>
                    <div style="display:flex;gap:6px">
                        <select id="voice_cast_bgm_seconds" class="vc_field" style="width:auto"><option value="10">10초 (약 150)</option><option value="15">15초 (약 225)</option><option value="30">30초 (약 450)</option></select>
                        <select id="voice_cast_bgm_auto_max" class="vc_field" style="width:auto"><option value="3">3곡</option><option value="5">5곡</option><option value="10">10곡</option><option value="0">제한 없음</option></select>
                    </div>
                </div>
                <label>배경음악 볼륨: <span id="voice_cast_bgm_volume_val"></span></label>
                <input id="voice_cast_bgm_volume" type="range" min="0.05" max="0.8" step="0.05" />
                <div class="vc_section_title">음악 목록</div>
                <div class="vc_hint vc_sub">오른쪽 칸이 분위기 이름이에요 (영어). 깡통이 이 이름을 보고 골라요. 예: calm music, tense music</div>
                <div id="voice_cast_bgm_list" class="vc_custom_sfx_list"></div>
                <div class="vc_direct_actions">
                    <div id="voice_cast_bgm_add" class="vc_btn" title="가진 음악 파일을 추가해요 (플러그인 없이도 돼요)"><i class="fa-solid fa-plus"></i><span>파일 추가</span></div>
                    <input id="voice_cast_bgm_file" type="file" accept="audio/*" multiple hidden />
                </div>
                <div class="vc_section_title">새 음악 만들기</div>
                <div id="voice_cast_bgm_maker_hint" class="vc_hint vc_sub"></div>
                <div id="voice_cast_bgm_maker">
                    <input id="voice_cast_bgm_prompt" type="text" class="vc_field" placeholder="분위기를 영어로: calm morning, acoustic guitar" />
                    <div class="vc_direct_actions">
                        <select id="voice_cast_bgm_secs" class="vc_field" style="width:auto" title="길이">
                            <option value="10">10초</option><option value="15">15초</option><option value="30">30초</option><option value="60">1분</option>
                        </select>
                        <div id="voice_cast_bgm_make" class="vc_btn"><i class="fa-solid fa-music"></i><span>만들기</span></div>
                    </div>
                </div>
                <div id="voice_cast_bgm_status" class="vc_hint vc_sub" role="status" aria-live="polite"></div>
                    </div>
                </section>
                <section class="vc_page" data-group="direct" role="tabpanel" hidden>
                    <div class="vc_page_title">🎙️ 대사 스튜디오</div>
                    <div class="vc_group_body">
                <div class="vc_hint">채팅과 상관없이, 적은 글을 고른 목소리로 그대로 읽어요. [cheerful] 같은 태그도 적은 대로 보내요.</div>
                <div class="vc_hint vc_sub">캐릭터를 고르면 그 캐릭터의 목소리 · 억양 · 음량을 따라요. 읽을 때 크레딧을 쓰고, 같은 글은 다시 안 만들어요.</div>
                <div class="vc_hint vc_sub">소리를 넣으려면 아래 "+ 🔔 효과음 줄"을 눌러요. 영어로 소리 이름만 적으면 돼요 (예: zipper).</div>
                <details class="vc_direct_tags">
                    <summary>🏷️ 태그 목록 (누르면 글에 들어가요)</summary>
                    <div class="vc_hint vc_sub">ElevenLabs v3 · v4가 알아듣는 태그예요. 목록에 없어도 영어로 쓰면 돼요 (예: [nervous laugh]).</div>
                    <div id="voice_cast_direct_tags"></div>
                </details>
                <div id="voice_cast_direct_list" class="vc_direct_list"></div>
                <div class="vc_direct_actions">
                    <div id="voice_cast_direct_add" class="vc_btn" title="줄을 하나 더 만들어요. 줄마다 다른 목소리를 고를 수 있어요."><i class="fa-solid fa-plus"></i><span>대사 줄</span></div>
                    <div id="voice_cast_direct_add_sfx" class="vc_btn" title="효과음 줄을 하나 더 만들어요. 영어로 소리 이름만 적으면 돼요."><i class="fa-solid fa-plus"></i><span>🔔 효과음 줄</span></div>
                    <div id="voice_cast_direct_add_music" class="vc_btn" title="음악 줄을 만들어요. 분위기를 영어로 적으면 음악이 나와요. (MultiCast Sound 플러그인 필요)"><i class="fa-solid fa-plus"></i><span>🎵 음악 줄</span></div>
                    <div id="voice_cast_direct_play" class="vc_btn"><i class="fa-solid fa-play"></i><span>전부 읽기</span></div>
                    <div id="voice_cast_direct_stop" class="vc_btn"><i class="fa-solid fa-stop"></i><span>멈춤</span></div>
                    <div id="voice_cast_direct_save" class="vc_btn" title="위에서부터 차례로 이어 붙인 파일 하나로 받아요"><i class="fa-solid fa-download"></i><span>한 파일로 저장</span></div>
                </div>
                <div id="voice_cast_direct_status" class="vc_hint vc_sub" role="status" aria-live="polite"></div>
                    </div>
                </section>
                <section class="vc_page" data-group="song" role="tabpanel" hidden>
                    <div class="vc_page_title">🎤 노래 공장</div>
                    <div class="vc_group_body">
                <div class="vc_hint">노래를 만들거나 가져와서, 부르는 목소리를 고른 목소리로 바꿔요. 채팅과는 상관없이 여기서만 돌아가요.</div>
                <div class="vc_hint vc_sub">재미로 듣는 품질이에요. 목소리에 기계음이 조금 섞일 수 있어요.</div>
                <div id="voice_cast_song_need" class="vc_hint vc_sub" role="status"></div>
                <div class="vc_row">
                    <div class="vc_btn manage-api-keys" data-key="api_key_huggingface" title="실리태번 비밀 저장소에 키를 저장해요. 목소리를 바꿀 때만 서버에서 읽어요.">
                        <i class="fa-solid fa-key"></i><span>Hugging Face 키 설정</span>
                    </div>
                    <div id="voice_cast_song_check" class="vc_btn" title="서버 플러그인과 키가 준비됐는지 다시 확인해요 (크레딧 안 씀)"><i class="fa-solid fa-plug-circle-check"></i><span>연결 확인</span></div>
                </div>
                <div class="vc_hint vc_sub">목소리를 바꿀 때 노래의 보컬과 목소리 샘플이 외부 서비스(Hugging Face)로 전송돼요. 사용 권한이 있는 목소리와 노래만 써 주세요. 무료 키는 하루에 몇 곡까지 돼요.</div>
                <div id="voice_cast_song_form">
                    <div class="vc_section_title">어떤 노래</div>
                    <select id="voice_cast_song_source" class="vc_field">
                        <option value="make">새로 만들기</option>
                        <option value="song">노래 · 영상 파일 가져오기 (보컬과 반주를 나눠 줘요)</option>
                        <option value="parts">보컬 · 반주 파일을 따로 가져오기</option>
                    </select>
                    <div id="voice_cast_song_src_make">
                        <input id="voice_cast_song_prompt" type="text" class="vc_field" maxlength="400" placeholder="분위기를 영어로: slow dark waltz, piano and strings" />
                        <textarea id="voice_cast_song_lyrics" class="vc_field vc_song_lyrics" rows="4" maxlength="1200" placeholder="가사 (비워 두면 알아서 지어요)"></textarea>
                        <div class="vc_row">
                            <label for="voice_cast_song_secs">길이</label>
                            <select id="voice_cast_song_secs" class="vc_field" style="width:auto"><option value="30">30초</option><option value="60">1분</option><option value="120">2분</option></select>
                        </div>
                        <div class="vc_row">
                            <label for="voice_cast_song_gender">부르는 목소리</label>
                            <div style="display:flex;gap:6px">
                                <select id="voice_cast_song_gender" class="vc_field" style="width:auto" title="노래를 처음부터 이 성별의 보컬로 만들어요. 고른 목소리와 같게 하면 가장 자연스러워요."><option value="f">여자</option><option value="m">남자</option></select>
                                <select id="voice_cast_song_range" class="vc_field" style="width:auto" title="노래의 음 높이예요. 고른 목소리가 평소에 말하는 높이와 가까울수록 그 목소리처럼 들려요. 잘 모르겠으면 낮게로 두세요."><option value="low">낮게</option><option value="mid">보통</option><option value="high">높게</option></select>
                            </div>
                        </div>
                    </div>
                    <div id="voice_cast_song_src_song">
                        <div class="vc_direct_actions vc_song_pick">
                            <div class="vc_btn vc_song_pick_btn" data-slot="songFile" title="보컬이 들어 있는 노래 파일이나 영상 파일 하나를 골라요"><i class="fa-solid fa-file-audio"></i><span>노래 · 영상 파일 고르기</span></div>
                            <span class="vc_hint vc_sub vc_song_pick_name" data-slot="songFile"></span>
                        </div>
                    </div>
                    <div id="voice_cast_song_src_parts">
                        <div class="vc_direct_actions vc_song_pick">
                            <div class="vc_btn vc_song_pick_btn" data-slot="vocalFile" title="보컬만 들어 있는 파일을 골라요. 울림이 적을수록 잘 바뀌어요."><i class="fa-solid fa-microphone-lines"></i><span>보컬 파일 고르기</span></div>
                            <span class="vc_hint vc_sub vc_song_pick_name" data-slot="vocalFile"></span>
                        </div>
                        <div class="vc_direct_actions vc_song_pick">
                            <div class="vc_btn vc_song_pick_btn" data-slot="backingFile" title="반주만 들어 있는 파일을 골라요. 보컬 파일과 길이 · 시작점이 같아야 해요."><i class="fa-solid fa-music"></i><span>반주 파일 고르기</span></div>
                            <span class="vc_hint vc_sub vc_song_pick_name" data-slot="backingFile"></span>
                        </div>
                    </div>
                    <input id="voice_cast_song_pick" type="file" accept="audio/*" hidden />
                    <div id="voice_cast_song_src_hint" class="vc_hint vc_sub"></div>
                    <div id="voice_cast_song_cut">
                        <audio id="voice_cast_song_preview" class="vc_song_audio" controls preload="metadata" hidden></audio>
                        <div class="vc_row">
                            <label for="voice_cast_song_cut_len">쓸 길이</label>
                            <select id="voice_cast_song_cut_len" class="vc_field" style="width:auto" title="고른 파일에서 이만큼만 잘라서 써요. 짧을수록 빠르고 크레딧도 덜 들어요."><option value="30">30초</option><option value="60">1분</option><option value="120">2분</option><option value="0">전체</option></select>
                        </div>
                        <div class="vc_row">
                            <label for="voice_cast_song_cut_start">시작 (분:초)</label>
                            <div style="display:flex;gap:6px;align-items:center">
                                <input id="voice_cast_song_cut_start" type="text" class="vc_field" style="width:5.5em" inputmode="numeric" maxlength="8" placeholder="0:00" />
                                <div id="voice_cast_song_cut_here" class="vc_btn" title="위에서 들어 보다가 누르면, 지금 듣고 있는 곳이 시작점이 돼요"><i class="fa-solid fa-location-dot"></i><span>지금 듣는 곳부터</span></div>
                            </div>
                        </div>
                    </div>
                    <div class="vc_section_title">누구 목소리로</div>
                    <select id="voice_cast_song_voice" class="vc_field"></select>
                    <div class="vc_row">
                        <label for="voice_cast_song_pitch">음높이</label>
                        <select id="voice_cast_song_pitch" class="vc_field" style="width:auto" title="노래의 보컬과 고른 목소리의 성별이 다를 때만 옮겨요. 한 옥타브씩이라 반주와는 계속 맞아요."></select>
                    </div>
                    <div class="vc_row">
                        <label for="voice_cast_song_sample">목소리 샘플</label>
                        <select id="voice_cast_song_sample" class="vc_field" style="width:auto"><option value="auto">자동으로 만들기</option><option value="file">파일 올리기</option></select>
                    </div>
                    <div class="vc_row" id="voice_cast_song_lang_row">
                        <label for="voice_cast_song_lang">샘플이 읽을 말</label>
                        <select id="voice_cast_song_lang" class="vc_field" style="width:auto" title="그 목소리가 평소에 쓰는 말로 고르면 샘플이 깨끗해요"><option value="ko">한국어</option><option value="en">영어</option><option value="ja">일본어</option></select>
                    </div>
                    <div id="voice_cast_song_file_row" class="vc_direct_actions vc_song_pick">
                        <div class="vc_btn vc_song_pick_btn" data-slot="sampleFile" title="그 목소리가 또박또박 말하는 파일을 골라요. 앞의 25초만 쓰니까, 깨끗한 부분이 앞에 오게 해 주세요."><i class="fa-solid fa-file-audio"></i><span>샘플 파일 고르기</span></div>
                        <span class="vc_hint vc_sub vc_song_pick_name" data-slot="sampleFile"></span>
                    </div>
                    <details class="vc_direct_tags">
                        <summary>⚙️ 변환 서비스 주소</summary>
                        <div class="vc_hint vc_sub">기본 주소가 꺼졌을 때만 바꿔요. Hugging Face Space를 "주인/이름" 모양으로 적어요. 비워 두면 기본 주소를 써요.</div>
                        <input id="voice_cast_song_space" type="text" class="vc_field" maxlength="200" placeholder="비워 두면 기본 주소" />
                    </details>
                    <div class="vc_direct_actions">
                        <div id="voice_cast_song_make" class="vc_btn"><i class="fa-solid fa-microphone-lines"></i><span>만들기</span></div>
                        <div id="voice_cast_song_new" class="vc_btn" title="같은 설명으로 노래를 처음부터 새로 만들어요 (크레딧을 다시 써요)"><i class="fa-solid fa-rotate"></i><span>새 곡으로 다시</span></div>
                    </div>
                    <div id="voice_cast_song_cost" class="vc_hint vc_sub"></div>
                </div>
                <div id="voice_cast_song_status" class="vc_hint vc_sub" role="status" aria-live="polite"></div>
                <div id="voice_cast_song_result" hidden>
                    <div class="vc_section_title">완성</div>
                    <audio id="voice_cast_song_audio" class="vc_song_audio" controls preload="metadata"></audio>
                    <label>목소리 크기: <span id="voice_cast_song_vocal_val"></span></label>
                    <input id="voice_cast_song_vocal" type="range" min="0.4" max="2" step="0.1" />
                    <label>울림: <span id="voice_cast_song_reverb_val"></span></label>
                    <input id="voice_cast_song_reverb" type="range" min="0" max="1" step="0.05" />
                    <label class="vc_check vc_sw" title="쏘는 소리와 ㅅ · ㅆ 소리를 조금 누르고, 크기가 들쭉날쭉한 것을 고르게 해서 반주에 잘 묻히게 해요."><input id="voice_cast_song_polish" type="checkbox" /><span>목소리 다듬기</span></label>
                    <label class="vc_check vc_sw" title="같은 목소리를 좌우에 얇게 한 겹씩 더 깔아서 풍성하게 해요. 곡에 따라 어색할 수 있어요."><input id="voice_cast_song_double" type="checkbox" /><span>목소리 겹치기 (더블링)</span></label>
                    <div class="vc_direct_actions">
                        <div id="voice_cast_song_save" class="vc_btn"><i class="fa-solid fa-download"></i><span>파일로 받기</span></div>
                        <div id="voice_cast_song_keep" class="vc_btn" title="🎵 배경음악 목록에 넣어요"><i class="fa-solid fa-music"></i><span>배경음악에 넣기</span></div>
                    </div>
                    <div class="vc_hint vc_sub">완성된 곡은 아래 "만든 노래"에 자동으로 보관돼요.</div>
                </div>
                <div class="vc_section_title">만든 노래</div>
                <div class="vc_hint vc_sub">이 브라우저에 보관돼요 (최대 ${SONG_KEEP_MAX}곡, 넘으면 오래된 것부터 지워져요). 다른 기기와는 따로예요.</div>
                <audio id="voice_cast_song_kept_audio" class="vc_song_audio" controls preload="metadata" hidden></audio>
                <div id="voice_cast_song_kept" class="vc_song_kept"></div>
                    </div>
                </section>
                <section class="vc_page" data-group="view" role="tabpanel" hidden>
                    <div class="vc_page_title">🎨 화면</div>
                    <div class="vc_group_body">
                <label class="vc_check vc_sw" title="입력창 위에 작은 손잡이가 생겨요. 위로 밀거나 누르면 플레이어가 올라와요."><input id="voice_cast_player" type="checkbox" /><span>🎧 하단 플레이어</span></label>
                <label class="vc_check vc_sw" title="켜면: 아무것도 재생 중이 아닐 때 ⏯를 누르면 지금 화면에 제일 크게 보이는 메시지를 재생해요. 음성이 없으면 그 자리에서 만들어요. 끄면: 예전처럼 마지막으로 들은 줄부터 이어서 나와요."><input id="voice_cast_player_seen" type="checkbox" /><span>👀 ⏯는 보이는 메시지부터</span></label>
                <div class="vc_hint vc_sub">입력창 위 짧은 선을 위로 밀거나 눌러서 열어요</div>
                <label class="vc_check vc_sw" title="메시지 … 메뉴를 열지 않아도 🔊(재생)과 📜(대본) 버튼이 메시지에 바로 보여요."><input id="voice_cast_quick" type="checkbox" /><span>🔊 📜 버튼 메시지에 바로 보이기</span></label>
                <label class="vc_check vc_sw"><input id="voice_cast_highlight" type="checkbox" /><span>읽는 대사 채팅에 형광펜 표시</span></label>
                    </div>
                </section>
                <section class="vc_page" data-group="store" role="tabpanel" hidden>
                    <div class="vc_page_title">💾 저장 · 백업</div>
                    <div class="vc_group_body">
                <div class="vc_hint">한 번 만든 음성은 이 브라우저에 저장돼서 다시 들을 땐 크레딧을 안 써요. 용량을 넘으면 오래된 것부터 지워져요.</div>
                <div class="vc_row">
                    <label for="voice_cast_cache_mb">최대 용량 (MB)</label>
                    <input id="voice_cast_cache_mb" type="number" class="vc_field" min="10" max="5000" step="10" style="width:90px" />
                </div>
                <div class="vc_row">
                    <span id="voice_cast_cache_stats" class="vc_hint"></span>
                    <div id="voice_cast_saved_list" class="vc_btn"><i class="fa-solid fa-list"></i><span>이 채팅 음성 목록</span></div>
                    <div id="voice_cast_all_list" class="vc_btn"><i class="fa-solid fa-folder-open"></i><span>모든 깡통 음성 · ⭐</span></div>
                    <div id="voice_cast_cache_clear" class="vc_btn"><i class="fa-solid fa-broom"></i><span>전부 지우기</span></div>
                </div>
                <div class="vc_section_title">📜 대본 지우기</div>
                <div class="vc_hint">이 채팅에 저장된 대본(모든 음성 언어 · 이전 대본)을 전부 지워요. 만들어둔 음성 파일은 남고, 다시 들으면 대사를 새로 분류해요.</div>
                <div class="vc_row">
                    <div id="voice_cast_clear_scripts" class="vc_btn"><i class="fa-solid fa-scroll"></i><span>이 채팅 대본 전부 지우기</span></div>
                </div>
                <div class="vc_section_title">📦 설정 옮기기</div>
                <div class="vc_hint">캐스트(깡통별·공통), 기본 목소리, 분류·연기 설정을 파일 하나로 저장하고 다른 기기에서 불러와요. API 키는 들어가지 않아요.</div>
                <div class="vc_row">
                    <div id="voice_cast_export" class="vc_btn"><i class="fa-solid fa-file-export"></i><span>내보내기</span></div>
                    <div id="voice_cast_import" class="vc_btn"><i class="fa-solid fa-file-import"></i><span>가져오기</span></div>
                    <input id="voice_cast_import_file" type="file" accept=".json,application/json" style="display:none" />
                </div>
                    </div>
                </section>
                <section class="vc_page" data-group="advanced" role="tabpanel" hidden>
                    <div class="vc_page_title">⚙️ 고급</div>
                    <div class="vc_group_body">
                <div class="vc_row">
                    <label for="voice_cast_max_tokens">최대 응답 토큰</label>
                    <input id="voice_cast_max_tokens" type="number" class="vc_field" min="256" max="16000" step="128" style="width:90px" />
                </div>
                <label class="vc_check vc_sw"><input id="voice_cast_show_classify_time" type="checkbox" /><span>⏱️ 분류 걸린 시간 보기</span></label>
                <div class="vc_hint vc_sub">대사 분류가 끝날 때마다 몇 초 걸렸는지 잠깐 알려줘요. 느릴 때 원인을 찾는 용도예요.</div>
                <div class="vc_row">
                    <label for="voice_cast_context_chars">이전 메시지 참고 길이 (글자, 0=안 씀)</label>
                    <input id="voice_cast_context_chars" type="number" class="vc_field" min="0" max="10000" step="100" style="width:90px" />
                </div>
                <div class="vc_row">
                    <label for="voice_cast_translation_wait">자동 재생 시 번역 기다리기 (초, 0=안 기다림)</label>
                    <input id="voice_cast_translation_wait" type="number" class="vc_field" min="0" max="60" step="1" style="width:70px" />
                </div>
                <div class="vc_row">
                    <label for="voice_cast_concurrency">동시 생성 개수</label>
                    <input id="voice_cast_concurrency" type="number" class="vc_field" min="1" max="5" step="1" style="width:60px" />
                </div>
                    </div>
                </section>
                </div>
            </div>
        </div>
    </div>`;
}

function bindSettingsUI() {
    const s = getSettings();
    const ctx = SillyTavern.getContext();

    const bindCheck = (id, key) => {
        $(id).prop('checked', !!s[key]).on('change', function () {
            s[key] = $(this).prop('checked');
            save();
        });
    };
    const bindNumber = (id, key) => {
        $(id).val(s[key]).on('change', function () {
            const v = Number($(this).val());
            s[key] = Number.isFinite(v) ? v : defaultSettings[key];
            save();
        });
    };
    const bindRange = (id, key, fmt) => {
        const $out = $(`${id}_val`);
        $(id).val(s[key]);
        $out.text(fmt(s[key]));
        $(id).on('input', function () {
            s[key] = Number($(this).val());
            $out.text(fmt(s[key]));
            save();
        });
    };
    const pct = v => `${Math.round(Number(v) * 100)}%`;

    bindCheck('#voice_cast_enabled', 'enabled');
    $('#voice_cast_enabled').on('change', applyPlayerSetting);
    syncListeningUI();
    updateGenerationUI();
    $('#voice_cast_listening_mode').on('change', function () {
        stopPlayback();
        generationEpoch++;
        for (const cancel of generationQueues) cancel();
        setListeningMode(String($(this).val()), false);
        syncListeningUI();
        refreshLineButtons({ rebuild: true });
    });
    $('#voice_cast_precreate').on('change', function () {
        generationEpoch++;
        for (const cancel of generationQueues) cancel();
        setListeningMode(listeningMode(), !!this.checked);
        syncListeningUI();
        refreshLineButtons({ rebuild: true });
    });
    $('#voice_cast_generation_toggle').on('click', () => {
        if (generationPaused) resumeGeneration();
        else stopGeneration();
    });
    bindCheck('#voice_cast_quick', 'quickButtons');
    bindCheck('#voice_cast_player', 'player');
    bindCheck('#voice_cast_player_seen', 'playerSeen');
    $('#voice_cast_player_seen').on('change', updatePlayer);
    $('#voice_cast_player').on('change', applyPlayerSetting);
    bindCheck('#voice_cast_line_btns', 'lineButtons');
    bindCheck('#voice_cast_hold', 'holdToPlay');
    $('#voice_cast_hold').on('change', () => { refreshLineButtons({ rebuild: true }); $('body').toggleClass('vc_hold_on', !!getSettings().holdToPlay); });
    $('body').toggleClass('vc_hold_on', !!s.holdToPlay);
    $('#voice_cast_line_btns').on('change', () => refreshLineButtons());
    $('#voice_cast_saved_list').on('click', openSavedList);
    $('#voice_cast_all_list').on('click', () => openAllVoices());
    $('#voice_cast_quick').on('change', applyQuickButtons);
    bindCheck('#voice_cast_thoughts', 'includeThoughts');
    const syncLangUI = () => {
        $('#voice_cast_voice_lang').val(s.voiceLang);
        $('#voice_cast_translate_block').toggle(s.voiceLang === 'translate');
        updateWandItem();
    };
    const LANG_PRESETS = ['English', 'Japanese', 'Korean', 'Chinese', 'French', 'Spanish', 'German'];
    const syncTranslatePick = () => {
        const preset = LANG_PRESETS.find(l => l.toLowerCase() === String(s.translateTo || '').trim().toLowerCase());
        $('#voice_cast_translate_pick').val(preset ?? '__custom__');
        $('#voice_cast_translate_to').val(s.translateTo).toggle(!preset);
    };
    syncTranslatePick();
    $('#voice_cast_translate_pick').on('change', function () {
        const v = String($(this).val());
        if (v === '__custom__') {
            $('#voice_cast_translate_to').val('').show().trigger('focus');
            return;
        }
        s.translateTo = v;
        $('#voice_cast_translate_to').val(v).hide();
        save();
        updateWandItem();
    });
    syncLangUI();
    $('#voice_cast_voice_lang').on('change', function () {
        s.voiceLang = String($(this).val());
        save();
        syncLangUI();
    });
    $('#voice_cast_translate_to').on('change', function () {
        s.translateTo = String($(this).val() ?? '').trim() || 'English';
        $(this).val(s.translateTo);
        save();
        updateWandItem();
    });
    bindCheck('#voice_cast_use_tags', 'useTags');
    bindCheck('#voice_cast_sentence_tags', 'sentenceTags');
    bindCheck('#voice_cast_normalize', 'normalize');
    bindCheck('#voice_cast_sfx_engine', 'sfxEngine');
    $('#voice_cast_bgm').prop('checked', s.bgm !== false).on('change', function () { s.bgm = !!this.checked; save(); setTimeout(updateInlinePrompt, 0); });
    $('#voice_cast_bgm_auto').prop('checked', !!s.bgmAuto).on('change', function () { s.bgmAuto = !!this.checked; save(); syncBgmMaker(); setTimeout(updateInlinePrompt, 0); });
    $('#voice_cast_bgm_seconds').val(String([10, 15, 30].includes(Number(s.bgmSeconds)) ? Number(s.bgmSeconds) : 10)).on('change', function () { s.bgmSeconds = Number(this.value) || 10; save(); });
    $('#voice_cast_bgm_auto_max').val(String([3, 5, 10, 0].includes(Number(s.bgmAutoMax)) ? Number(s.bgmAutoMax) : 5)).on('change', function () { s.bgmAutoMax = Number(this.value) || 0; save(); syncBgmMaker(); });
    {
        const show = () => $('#voice_cast_bgm_volume_val').text(`${Math.round((Number(s.bgmVolume) || 0.25) * 100)}%`);
        $('#voice_cast_bgm_volume').val(Number(s.bgmVolume) || 0.25).on('input change', function () {
            s.bgmVolume = Number(this.value) || 0.25;
            show();
            save();
            // music that is playing follows the slider
            for (const a of activeBeds()) if (a._vcMusic) { a._vcBase = Math.min(1, (Number(s.volume) || 0) * bedLevel(a._vcKey)); }
            balanceBeds(200);
        });
        show();
    }
    $('#voice_cast_sfxgen_seconds').val(String(Number(s.sfxGenSeconds) || 0)).on('change', function () {
        s.sfxGenSeconds = Number(this.value) || 0;
        save();
    });
    if ($('#voice_cast_sfxgen_seconds').val() === null) $('#voice_cast_sfxgen_seconds').val('3');
    $('#voice_cast_sfxgen_check').on('click', async function () {
        $('#voice_cast_sfxgen_status').text('확인하는 중…');
        await probeSoundPlugin();
    });
    syncSoundPluginUI();
    bindDirectUI();
    bindBgmUI();
    bindSongUI();
    $('#voice_cast_normalize_reset').on('click', function (e) {
        e.preventDefault();
        s.loudStats = {};
        normCache = null;
        save();
        toastr.info('목소리 크기 측정값을 지웠어요. 새로 만드는 음성부터 다시 재요.', 'MultiCast TTS');
    });
    bindCheck('#voice_cast_v4_tags', 'v4Tags');
    bindCheck('#voice_cast_highlight', 'highlight');
    bindNumber('#voice_cast_translation_wait', 'translationWaitSec');
    bindNumber('#voice_cast_max_tokens', 'maxTokens');
    bindCheck('#voice_cast_show_classify_time', 'showClassifyTime');
    bindNumber('#voice_cast_context_chars', 'contextChars');
    bindCheck('#voice_cast_fast', 'fastClassify');
    bindCheck('#voice_cast_inline', 'inlineTags');
    renderInlineStats();
    $('#voice_cast_inline, #voice_cast_enabled, #voice_cast_thoughts').on('change', () => setTimeout(updateInlinePrompt, 0));
    $('#voice_cast_solo').on('change', function () { setSolo(!!this.checked); });
    updateSoloUI();
    bindNumber('#voice_cast_concurrency', 'concurrency');
    bindRange('#voice_cast_stability', 'stability', pct);
    bindRange('#voice_cast_similarity', 'similarity', pct);
    bindRange('#voice_cast_volume', 'volume', pct);
    bindRange('#voice_cast_rate', 'rate', v => `${Number(v).toFixed(2).replace(/0$/, '')}배`);
    $('#voice_cast_rate').on('input', function () { if (currentAudio) currentAudio.playbackRate = Number($(this).val()) || 1; });
    const pauseFields = [
        ['#voice_cast_pause_same', 'pauseSame', v => (v ? `${(v / 1000).toFixed(2).replace(/0$/, '')}초` : '안 쉼')],
        ['#voice_cast_pause_change', 'pauseChange', v => (v ? `${(v / 1000).toFixed(2).replace(/0$/, '')}초` : '안 쉼')],
        ['#voice_cast_pause_narr', 'pauseNarr', v => (v ? `${Math.round(v * 100)}%` : '안 씀')],
        ['#voice_cast_pause_between', 'pauseBetween', v => (v ? `${(v / 1000).toFixed(1)}초` : '바로')],
    ];
    const syncPause = () => {
        for (const [id, key, fmt] of pauseFields) {
            $(id).val(s[key]);
            $(`${id}_val`).text(fmt(Number(s[key]) || 0));
        }
    };
    for (const [id, key, fmt] of pauseFields) {
        $(id).on('input', function () {
            s[key] = Number($(this).val());
            $(`${id}_val`).text(fmt(s[key]));
            save();
        });
    }
    $('.vc_pause_preset').on('click', function () {
        const p = PACING[$(this).data('preset')];
        Object.assign(s, p ? { pauseSame: p.same, pauseChange: p.change, pauseNarr: p.perChar / 12, pauseBetween: p.between } : { pauseSame: 0, pauseChange: 0, pauseNarr: 0, pauseBetween: 600 });
        save();
        syncPause();
    });
    syncPause();
    bindCheck('#voice_cast_continue', 'continuePlay');
    bindCheck('#voice_cast_step', 'stepMode');
    bindCheck('#voice_cast_skip_hidden', 'skipHidden');
    $('#voice_cast_listen_on').on('change', function () {
        const st = listenState(true);
        if (!st) return;
        st.on = !!this.checked;
        save();
        renderListenList();
        refreshLineButtons({ rebuild: true });
    });
    renderListenList();
    $('#voice_cast_step').on('change', updatePlayer);
    $('#voice_cast_continue_mode').val(s.continueMode).on('change', function () {
        s.continueMode = String($(this).val());
        save();
    });

    $('#voice_cast_emotion').val(s.emotionLevel).on('change', function () {
        s.emotionLevel = String($(this).val());
        save();
    });
    $('#voice_cast_extra').val(s.extraInstructions).on('input', function () {
        s.extraInstructions = String($(this).val());
        save();
    });
    $('#voice_cast_thought_tag').val(s.thoughtTag).on('input', function () {
        s.thoughtTag = String($(this).val()).replace(/[[\]]/g, '').trim();
        save();
    });
    // Model: preset list or a custom-typed model_id (so new models work without an update)
    const $model = $('#voice_cast_model');
    const $customBlock = $('#voice_cast_custom_model_block');
    const $customInput = $('#voice_cast_custom_model');
    if (isPresetModel(s.model)) {
        $model.val(s.model);
    } else {
        $model.val('__custom__');
        $customInput.val(s.model);
        $customBlock.show();
    }
    $model.on('change', function () {
        const v = String($(this).val());
        if (v === '__custom__') {
            $customBlock.show();
            const typed = String($customInput.val() ?? '').trim();
            if (typed) { s.model = typed; save(); }
            $customInput.trigger('focus');
        } else {
            $customBlock.hide();
            s.model = v;
            save();
        }
    });
    $customInput.on('input', function () {
        const typed = String($(this).val() ?? '').trim();
        if (typed) { s.model = typed; save(); }
    });

    // Audio cache
    bindNumber('#voice_cast_cache_mb', 'audioCacheMB');
    const refreshCacheStats = async () => {
        const { count, mb } = await cacheStats();
        $('#voice_cast_cache_stats').text(`저장된 음성 ${count}개 · ${mb.toFixed(1)}MB`);
    };
    refreshCacheStats();
    $('#voice_cast_settings').on('vc:open', () => { refreshCacheStats(); renderListenList(); });
    $('#voice_cast_clear_scripts').on('click', async () => {
        if (!(ctx.chat ?? []).length) { toastr.info('채팅을 먼저 열어주세요.', 'MultiCast TTS'); return; }
        const ok = await ctx.Popup.show.confirm('MultiCast TTS', '이 채팅의 대본을 전부 지울까요? 모든 음성 언어와 이전 대본까지 지워져요. 만든 음성 파일은 남고, 다시 들으면 대사를 새로 분류해요(분류 AI 사용).');
        if (!ok) return;
        const n = await clearChatScripts();
        toastr.success(n ? `대본 ${n}개를 지웠어요.` : '지울 대본이 없어요.', 'MultiCast TTS');
    });
    $('#voice_cast_cache_clear').on('click', async () => {
        const ok = await ctx.Popup.show.confirm('MultiCast TTS', '저장된 음성을 전부 지울까요? ⭐ 즐겨찾기한 음성은 남겨요. 다시 들으면 새로 생성돼요(크레딧 사용).');
        if (!ok) return;
        await clearAudioCache();
        refreshCacheStats();
        toastr.success('저장된 음성을 지웠어요.', 'MultiCast TTS');
    });

    // Connection profile dropdown
    try {
        ctx.ConnectionManagerRequestService.handleDropdown(
            '#voice_cast_profile',
            s.profileId,
            (profile) => {
                s.profileId = profile?.id ?? '';
                save();
            },
        );
        const $first = $('#voice_cast_profile option[value=""]');
        $first.text('(현재 메인 API 사용)');
    } catch (e) {
        console.warn(LOG, 'Connection Manager unavailable:', e);
        $('#voice_cast_profile').html('<option value="">(Connection Manager 꺼짐 — 메인 API 사용)</option>').prop('disabled', true);
        s.profileId = '';
    }

    // Default voices
    $('#voice_cast_male_voice').on('change', function () { s.maleVoiceId = String($(this).val()); save(); });
    $('#voice_cast_female_voice').on('change', function () { s.femaleVoiceId = String($(this).val()); save(); });
    $('#voice_cast_unknown_voice').on('change', function () { s.unknownVoiceId = String($(this).val()); save(); });
    $('#voice_cast_sfx_voice').on('change', function () { s.sfxVoiceId = String($(this).val()); save(); });
    bindCustomSfxUI();
    $('#voice_cast_sfx_local').prop('checked', s.sfxLocal !== false).on('change', function () { s.sfxLocal = !!this.checked; save(); });
    bindCheck('#voice_cast_sfx_overlay', 'sfxOverlay');
    // other voice services: switch, model, MiniMax voice ids — the voice pickers refresh when something changes
    const reloadVoicesSoon = (() => { let t = 0; return () => { clearTimeout(t); t = setTimeout(() => loadVoices(false).catch(() => {}), 600); }; })();
    for (const [id, key, block] of [['#voice_cast_gemini_on', 'geminiOn', '#voice_cast_gemini_block'], ['#voice_cast_minimax_on', 'minimaxOn', '#voice_cast_minimax_block'], ['#voice_cast_fish_on', 'fishOn', '#voice_cast_fish_block']]) {
        $(block).toggle(!!s[key]);
        $(id).prop('checked', !!s[key]).on('change', function () {
            s[key] = !!this.checked;
            save();
            $(block).toggle(s[key]);
            reloadVoicesSoon();
        });
    }
    const geminiApiUi = () => {
        const vtx = s.geminiApi === 'vertexai';
        $('.vc_gemini_key_ais').toggle(!vtx);
        $('.vc_gemini_key_vtx, .vc_gemini_vtx_hint').toggle(vtx);
    };
    $('#voice_cast_gemini_api').val(s.geminiApi === 'vertexai' ? 'vertexai' : 'makersuite').on('change', function () { s.geminiApi = this.value; save(); geminiApiUi(); });
    geminiApiUi();
    $('#voice_cast_gemini_model').val(s.geminiModel ?? '').on('input', function () { s.geminiModel = String(this.value).trim() || defaultSettings.geminiModel; save(); });
    $('#voice_cast_minimax_model').val(s.minimaxModel ?? '').on('input', function () { s.minimaxModel = String(this.value).trim() || defaultSettings.minimaxModel; save(); });
    $('#voice_cast_minimax_host').val(s.minimaxHost ?? defaultSettings.minimaxHost).on('change', function () { s.minimaxHost = String(this.value); save(); });
    $('#voice_cast_minimax_voices').val(s.minimaxVoices ?? '').on('input', function () { s.minimaxVoices = String(this.value); save(); reloadVoicesSoon(); });
    bindFishUI(reloadVoicesSoon);
    $('#voice_cast_sfx_generate').prop('checked', s.sfxGenerate !== false).on('change', function () { s.sfxGenerate = !!this.checked; save(); });
    bindCheck('#voice_cast_sfx_adult', 'adultSfx');
    $('#voice_cast_sfx_block').val(s.sfxBlock ?? '').on('input', function () { s.sfxBlock = String($(this).val() ?? '').slice(0, 2000); save(); });
    $('#voice_cast_sfx_adult').on('change', () => setTimeout(() => { updateInlinePrompt(); renderDirectTags(); }, 0));
    $('#voice_cast_sfx').prop('checked', !!s.sfxEnabled).on('change', function () { setSfx($(this).prop('checked')); });
    $('#voice_cast_load_voices').on('click', () => loadVoices(true).catch(() => {}));
    $('#voice_cast_check').on('click', checkConnection);

    // Cast list (delegated)
    // Cast lists (bot + shared), delegated
    const rowRef = (el) => {
        const $row = $(el).closest('.vc_cast_row');
        return { list: castArray(String($row.data('scope'))), i: Number($row.data('index')), scope: String($row.data('scope')) };
    };
    $('#voice_cast_settings')
        .on('click', '.vc_cast_add', function () {
            castArray(String($(this).data('scope'))).push({ names: '', gender: 'u', voiceId: '' });
            save();
            renderCastList();
            $(`#voice_cast_${$(this).data('scope') === 'bot' ? 'bot_cast_list' : 'cast_list'} .vc_cast_names`).last().trigger('focus');
        })
        .on('input', '.vc_cast_names', function () {
            const { list, i } = rowRef(this);
            if (list?.[i]) { list[i].names = String($(this).val()); save(); }
        })
        .on('change', '.vc_cast_gender', function () {
            const { list, i } = rowRef(this);
            if (list?.[i]) { list[i].gender = String($(this).val()); save(); }
        })
        .on('change', '.vc_cast_voice', function () {
            const { list, i } = rowRef(this);
            if (list?.[i]) { list[i].voiceId = String($(this).val()); save(); }
        })
        .on('click', '.vc_cast_delete', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            list.splice(i, 1);
            openAdv.clear();
            save();
            renderCastList();
        })
        .on('click', '.vc_cast_adv_toggle', function () {
            const { i, scope } = rowRef(this);
            openCastAdvPopup(scope, i);
        });
    $('#voice_cast_settings')
        .on('click', '.vc_cast_move', function () {
            const { list, i, scope } = rowRef(this);
            if (!list?.[i]) return;
            const target = castArray(scope === 'bot' ? 'global' : 'bot');
            if (!target) return;
            target.push(list.splice(i, 1)[0]);
            openAdv.clear();
            save();
            renderCastList();
        });

    $('#voice_cast_stop').on('click', stopPlayback);
    $('#voice_cast_export').on('click', exportSettings);
    $('#voice_cast_import').on('click', () => $('#voice_cast_import_file').val('').trigger('click'));
    $('#voice_cast_import_file').on('change', function () {
        const file = this.files?.[0];
        if (file) importSettings(file);
    });
    $('#voice_cast_show_script').on('click', showLastScript);
    foldLongHints();
    initSettingsDecor();
}

// ---------------------------------------------------------------------------
// Settings window: open / close / tabs (the drawer only keeps on-off, stop and the open button)
// ---------------------------------------------------------------------------

const SETTINGS_TABS = ['start', 'cast', 'play', 'acting', 'perform', 'sfx', 'bgm', 'direct', 'song', 'view', 'store', 'advanced'];

function settingsWindowOpen() {
    const el = document.getElementById('voice_cast_overlay');
    return !!el && !el.hidden;
}

function showSettingsTab(tab, { remember = true } = {}) {
    const s = getSettings();
    if (!SETTINGS_TABS.includes(tab)) tab = SETTINGS_TABS[0];
    const $root = $('#voice_cast_settings');
    $root.find('.vc_tab').each(function () {
        const on = this.dataset.tab === tab;
        this.classList.toggle('vc_on', on);
        this.setAttribute('aria-selected', String(on));
        if (on) { try { this.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ignore */ } }
    });
    $root.find('.vc_page').each(function () { this.hidden = this.dataset.group !== tab; });
    const pages = $root.find('.vc_pages')[0];
    if (pages) pages.scrollTop = 0;
    if (remember && s.panelTab !== tab) { s.panelTab = tab; save(); }
}

function openSettingsWindow(tab) {
    const overlay = document.getElementById('voice_cast_overlay');
    if (!overlay) return;
    overlay.hidden = false;
    showSettingsTab(tab || getSettings().panelTab || SETTINGS_TABS[0], { remember: !!tab });
    $('#voice_cast_settings').trigger('vc:open');
    syncSettingsDecor();
    renderQuickStrip();
    renderDirect();
    try { document.getElementById('voice_cast_settings')?.focus({ preventScroll: true }); } catch { /* ignore */ }
}

function closeSettingsWindow() {
    const overlay = document.getElementById('voice_cast_overlay');
    if (!overlay || overlay.hidden) return;
    stopPreview();
    directStop();
    stopBgmPreview();
    overlay.hidden = true;
}

/** Themes skip their recolouring only on elements that carry this mark themselves, so every node in the window gets it. */
function markNativeColors(root) {
    if (!root || root.nodeType !== 1) return;
    root.setAttribute('data-bl-native-ext-colors', '');
    for (const el of root.querySelectorAll('*')) el.setAttribute('data-bl-native-ext-colors', '');
}

/** Popup content gets the same treatment as the settings window: our palette (.vc_ui) + the theme opt-out mark on every node. */
function themeProof(el) {
    if (!el || el.nodeType !== 1) return;
    el.classList.add('vc_ui');
    markNativeColors(el);
    try {
        new MutationObserver((muts) => {
            for (const m of muts) for (const n of m.addedNodes) markNativeColors(n);
        }).observe(el, { childList: true, subtree: true });
    } catch { /* ignore */ }
}

function bindSettingsWindow() {
    const overlay = document.getElementById('voice_cast_overlay');
    const panel = document.getElementById('voice_cast_settings');
    if (!overlay || !panel) return;
    panel.tabIndex = -1;

    markNativeColors(overlay);
    try {
        new MutationObserver((muts) => {
            for (const m of muts) for (const n of m.addedNodes) markNativeColors(n);
        }).observe(panel, { childList: true, subtree: true });
    } catch { /* ignore */ }

    // drawer: a mirror of the on/off switch, stop, open
    const $mini = $('#voice_cast_enabled_mini');
    const $main = $('#voice_cast_enabled');
    $mini.prop('checked', $main.prop('checked')).on('change', function () {
        if ($main.prop('checked') !== this.checked) $main.prop('checked', this.checked).trigger('change');
    });
    $main.on('change', function () { $mini.prop('checked', this.checked); });
    $('#voice_cast_open').on('click', () => openSettingsWindow());
    $('#voice_cast_stop_mini').on('click', stopPlayback);

    $(panel).on('click keydown', '.vc_tab', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        showSettingsTab(this.dataset.tab);
    });
    $(panel).on('click keydown', '.vc_panel_close', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        closeSettingsWindow();
    });
    // tap on the dimmed area closes — only when the press both started and ended on it
    // (a theme's own dropdown layer sits outside the window and must not count as "outside")
    let downOnBackdrop = false;
    overlay.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === overlay; });
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay && downOnBackdrop) closeSettingsWindow();
        downOnBackdrop = false;
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !settingsWindowOpen()) return;
        // a popup or a dropdown on top of the window gets Escape first
        if (document.querySelector('dialog[open], [role="listbox"], .salty-pick-layer')) return;
        e.stopPropagation();
        closeSettingsWindow();
    }, true);

    showSettingsTab(getSettings().panelTab || SETTINGS_TABS[0], { remember: false });
}

/**
 * Long grey explanations fold behind a small ⓘ next to the setting they explain (tap to open/close).
 * Short ones and live status lines (they have an id) stay as they are.
 */
function foldLongHints() {
    $('#voice_cast_settings .vc_hint').each(function () {
        if (this.id || this.dataset.vcFold || $(this).closest('.vc_cast_row, .vc_custom_sfx_list, .vc_listen_list').length) return;
        if ((this.textContent || '').trim().length < 90) return; // the window has room: only the long ones fold
        this.dataset.vcFold = '1';
        this.hidden = true;
        const hint = this;
        const $i = $('<span class="vc_info fa-solid fa-circle-info" role="button" tabindex="0" title="설명 보기"></span>');
        $i.on('click keydown', (e) => {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();   // inside a <label>: don't flip the checkbox
            e.stopPropagation();
            hint.hidden = !hint.hidden;
            $i.toggleClass('vc_on', !hint.hidden);
        });
        let prev = this.previousElementSibling;
        if (prev?.matches('.vc_hint') && !prev.dataset.vcFold && prev.previousElementSibling?.matches('label, .vc_check')) prev = prev.previousElementSibling;
        if (prev && (prev.matches('label, .vc_check, .vc_row, .vc_section_title') )) {
            const $label = prev.matches('.vc_check') ? $(prev).find('span').first() : $(prev);
            $label.append(' ', $i);
        } else {
            $(this).before($('<div class="vc_info_row"></div>').append($i, ' <span class="vc_hint">설명</span>'));
        }
    });
}

// ---------------------------------------------------------------------------
// Settings panel decor: segmented buttons, 분류 방식, little status badges on each group
// ---------------------------------------------------------------------------

const MODE_HINTS = {
    full: 'AI가 지문까지 다 읽고 분류해요. 제일 정확하지만 느려요.',
    fast: '대사만 뽑아서 누가·어떤 감정인지 빠르게 분류해요.',
    inline: 'RP 모델이 답변을 쓰면서 같이 표시해요. 기다림 0초 · 빠진 대사는 빠른 분류로 메워요.',
    solo: '분류 없이 전부 이 깡통 목소리로 바로 읽어요. 속마음 읽기를 켜면 *별표*도 속삭이듯 읽어요. 깡통마다 따로 기억해요.',
};

function classifyMode() {
    const s = getSettings();
    if (soloOn()) return 'solo';
    if (s.inlineTags) return 'inline';
    return s.fastClassify ? 'fast' : 'full';
}

function setClassifyMode(mode) {
    const s = getSettings();
    if (mode === 'solo') {
        if (!currentBot()) { toastr.info('1인 모드는 채팅을 연 다음 고를 수 있어요.', 'MultiCast TTS'); return; }
        if (!soloOn()) setSolo(true);
    } else {
        if (soloOn()) setSolo(false);
        const inline = mode === 'inline';
        if (!!s.inlineTags !== inline) setInlineTags(inline);
        s.fastClassify = mode === 'fast' || inline; // 🚀 falls back to ⚡ when the tags are missing
        $('#voice_cast_fast').prop('checked', s.fastClassify);
        save();
        updateInlinePrompt();
    }
    syncSettingsDecor();
}

function syncSettingsDecor() {
    const $root = $('#voice_cast_settings');
    if (!$root.length) return;
    $root.find('.vc_seg[data-select]').each(function () {
        const v = String($('#' + this.dataset.select).val() ?? '');
        $(this).find('.vc_seg_btn').each(function () {
            const on = this.dataset.v === v;
            this.classList.toggle('vc_on', on);
            this.setAttribute('aria-checked', String(on));
        });
    });
    const mode = classifyMode();
    $('#voice_cast_mode_seg .vc_seg_btn').each(function () {
        const on = this.dataset.v === mode;
        this.classList.toggle('vc_on', on);
        this.setAttribute('aria-checked', String(on));
        if (this.dataset.v === 'solo') this.classList.toggle('vc_dim', !currentBot());
    });
    $('#voice_cast_mode_hint').text(MODE_HINTS[mode] ?? '');
    $('#voice_cast_inline_stats').toggle(mode === 'inline');
    updateGroupBadges();
    renderQuickStrip();
}

function updateGroupBadges() {
    const s = getSettings();
    const put = (key, text, warn = false) => {
        $(`#voice_cast_settings .vc_badge[data-badge="${key}"]`).text(text).toggleClass('vc_warn', !!warn).toggle(!!text);
    };
    put('start', voiceList.length ? `✅ 연결됨 · ${modelInfo(s.model).label}` : modelInfo(s.model).label);
    const cast = getBotCast() ?? [];
    const noVoice = cast.filter(e => !e.voiceId && String(e.names ?? '').trim()).length;
    put('cast', noVoice ? `목소리 없는 캐릭터 ${noVoice}` : (cast.length ? `${cast.length}명` : ''), noVoice > 0);
    const listenBits = [s.continuePlay && '이어 듣기', s.lineButtons && '▶', s.holdToPlay && '꾹', s.stepMode && '한 줄씩'].filter(Boolean);
    put('play', listenBits.join(' · '));
    put('acting', { full: '전체 분류', fast: '⚡ 빠른 분류', inline: '🚀 바로 듣기', solo: '👤 1인' }[classifyMode()]);
    put('perform', { subtle: '은은하게', natural: '자연스럽게', strong: '과감하게' }[s.emotionLevel] ?? '');
    const tunes = (s.customSfx ?? []).filter(isMusicEntry).length;
    put('bgm', s.bgm === false ? '꺼짐' : tunes ? `${tunes}곡` : '음악 없음');
    const mine = (s.customSfx ?? []).length - tunes;
    put('sfx', s.sfxEnabled ? ['켜짐', s.adultSfx && '🔞', mine && `내 소리 ${mine}`].filter(Boolean).join(' · ') : '꺼짐');
    put('view', [s.player && '플레이어', s.highlight && '형광펜', s.quickButtons && '🔊📜'].filter(Boolean).join(' · '));
    if (storeIndex) {
        const mb = Object.values(storeIndex).reduce((a, v) => a + (v?.size || 0), 0) / 1048576;
        put('store', `${mb.toFixed(0)} / ${s.audioCacheMB}MB`);
    }
}

let decorTimer = null;
function initSettingsDecor() {
    const $root = $('#voice_cast_settings');
    $root.on('click keydown', '.vc_seg[data-select] .vc_seg_btn', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const $sel = $('#' + $(this).closest('.vc_seg').data('select'));
        if ($sel.val() !== this.dataset.v) $sel.val(this.dataset.v).trigger('change');
        syncSettingsDecor();
    });
    $root.on('click keydown', '#voice_cast_mode_seg .vc_seg_btn', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        setClassifyMode(this.dataset.v);
    });
    // anything changed in the panel (or elsewhere: 요술봉, slash commands) → refresh the badges a moment later
    $root.on('change input click', () => {
        clearTimeout(decorTimer);
        decorTimer = setTimeout(syncSettingsDecor, 150);
    });
    try {
        const { eventSource, event_types } = SillyTavern.getContext();
        eventSource.on(event_types.CHAT_CHANGED, () => setTimeout(syncSettingsDecor, 300));
    } catch { /* ignore */ }
    loadIndex().then(() => syncSettingsDecor()).catch(() => {});
    syncSettingsDecor();
}

/** Handlers for the per-character settings panel (lives in its own window). */
function bindCastAdvHandlers($root) {
    const rowRef = (el) => {
        const $row = $(el).closest('.vc_cast_row');
        return { list: castArray(String($row.data('scope'))), i: Number($row.data('index')), scope: String($row.data('scope')) };
    };
    $root
        .on('change', '.vc_cast_temper', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const v = String($(this).val() ?? '');
            if (v) list[i].temper = v; else delete list[i].temper;
            save();
            renderCastList();
        })
        .on('change', '.vc_cast_range', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const v = Number($(this).val());
            if (v >= 1 && v <= 5) list[i].range = v; else delete list[i].range;
            save();
            renderCastList();
        })
        .on('change', '.vc_cast_accent, .vc_cast_accent_level, .vc_cast_accent_custom', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const $adv = $(this).closest('.vc_cast_adv');
            const pick = String($adv.find('.vc_cast_accent').val() ?? '');
            let v = '';
            if (pick === '__custom__') {
                v = cleanAccent($adv.find('.vc_cast_accent_custom').val());
                const known = splitAccent(v); // a listed accent typed by hand is stored in its listed spelling
                if (known.preset) v = `${known.level ? known.level + ' ' : ''}${known.preset}`;
            } else if (pick) {
                const level = String($adv.find('.vc_cast_accent_level').val() ?? '');
                v = `${ACCENT_LEVELS[level] !== undefined && level ? level + ' ' : ''}${pick}`;
            }
            if (v) list[i].accent = v; else delete list[i].accent;
            save();
            // keep "직접 입력" open while its box is still empty
            if (pick === '__custom__' && !v) {
                $adv.find('.vc_cast_accent_level').hide();
                $adv.find('.vc_cast_accent_custom').show().trigger('focus');
                $adv.find('.vc_cast_accent_hint').hide();
            } else {
                fillCastAccent($adv, v, list[i].voiceId);
            }
        })
        .on('change', '.vc_cast_always', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const v = String($(this).val() ?? '').split(',').map(t => t.trim().replace(/^\[|\]$/g, '')).filter(Boolean).join(', ');
            if (v) list[i].alwaysTags = v; else delete list[i].alwaysTags;
            $(this).val(v);
            save();
        })
        .on('change', '.vc_cast_note', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const v = String($(this).val() ?? '').trim();
            if (v) list[i].actingNote = v; else delete list[i].actingNote;
            save();
        })
        .on('input change', '.vc_cast_color', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            list[i].color = String($(this).val());
            $(this).closest('.vc_cast_row').find('.vc_cast_adv_toggle').addClass('vc_custom');
            save();
        })
        .on('click', '.vc_cast_color_reset', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            delete list[i].color;
            save();
            renderCastList();
        })
        .on('input', '.vc_cast_rate', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const v = Number($(this).val());
            list[i].rate = v;
            const $row = $(this).closest('.vc_cast_row');
            $row.find('.vc_cast_rate_val').text(`${v.toFixed(2).replace(/0$/, '')}배`);
            $row.find('.vc_cast_adv_toggle').addClass('vc_custom');
            save();
        })
        .on('input', '.vc_cast_vol', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const v = Number($(this).val());
            list[i].volume = v;
            const $row = $(this).closest('.vc_cast_row');
            $row.find('.vc_cast_vol_val').text(`${Math.round(v * 100)}%`);
            $row.find('.vc_cast_adv_toggle').addClass('vc_custom');
            save();
        })
        .on('input', '.vc_cast_stab, .vc_cast_sim', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            const isStab = $(this).hasClass('vc_cast_stab');
            const v = Number($(this).val());
            list[i][isStab ? 'stability' : 'similarity'] = v;
            const $row = $(this).closest('.vc_cast_row');
            $row.find(isStab ? '.vc_cast_stab_val' : '.vc_cast_sim_val').text(`${Math.round(v * 100)}%`);
            $row.find('.vc_cast_adv_toggle').addClass('vc_custom');
            save();
        })
        .on('click', '.vc_cast_adv_reset', function () {
            const { list, i } = rowRef(this);
            if (!list?.[i]) return;
            delete list[i].stability;
            delete list[i].similarity;
            delete list[i].volume;
            delete list[i].rate;
            delete list[i].temper;
            delete list[i].range;
            delete list[i].actingNote;
            delete list[i].alwaysTags;
            delete list[i].accent;
            delete list[i].color;
            save();
            renderCastList();
        })
        ;
}

// ---------------------------------------------------------------------------
// Slash commands
// ---------------------------------------------------------------------------

function registerCommands() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, SlashCommandNamedArgument, ARGUMENT_TYPE } = SillyTavern.getContext();
    if (!SlashCommandParser || !SlashCommand) return;

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'voicecast',
        aliases: ['multicast'],
        callback: async (args, value) => {
            const chat = SillyTavern.getContext().chat;
            const raw = String(value ?? '').trim();
            const id = raw === '' ? chat.length - 1 : Number(raw);
            if (!Number.isInteger(id) || !chat[id]) {
                toastr.warning('메시지 번호가 올바르지 않아요.', 'MultiCast TTS');
                return '';
            }
            await playMessage(id, { force: String(args?.force) === 'true' });
            return '';
        },
        namedArgumentList: SlashCommandNamedArgument ? [
            SlashCommandNamedArgument.fromProps({
                name: 'force',
                description: 'true면 대사를 다시 분류',
                typeList: ARGUMENT_TYPE ? [ARGUMENT_TYPE.BOOLEAN] : undefined,
                defaultValue: 'false',
            }),
        ] : [],
        unnamedArgumentList: SlashCommandArgument ? [
            SlashCommandArgument.fromProps({
                description: '메시지 번호 (비우면 마지막 메시지)',
                typeList: ARGUMENT_TYPE ? [ARGUMENT_TYPE.NUMBER] : undefined,
                isRequired: false,
            }),
        ] : [],
        helpString: '<div>MultiCast TTS로 메시지를 멀티보이스로 읽어요. 예: <code>/voicecast</code>, <code>/voicecast 12</code>, <code>/voicecast force=true</code></div>',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'voicecast-list',
        aliases: ['multicast-list'],
        callback: async () => { await openSavedList(); return ''; },
        helpString: '<div>이 채팅에서 만든 대사 음성 목록을 열어요.</div>',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'voicecast-save',
        aliases: ['multicast-save'],
        callback: async (_args, value) => {
            const chat = SillyTavern.getContext().chat;
            const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
            const kind = words.some(w => /^(wav|mix|그대로)$/i.test(w)) ? 'wav' : 'mp3';
            const num = words.find(w => /^\d+$/.test(w));
            const id = num === undefined ? chat.length - 1 : Number(num);
            if (!Number.isInteger(id) || !chat[id]) return '';
            await downloadMessageAudio(id, null, { kind });
            return '';
        },
        helpString: '<div>메시지 대사 전체를 파일 하나로 저장해요. 기본은 mp3(대사만 이어 붙임), <code>wav</code>를 붙이면 들리는 그대로(쉼·겹친 효과음·🔁 반복 포함). 예: <code>/voicecast-save</code>, <code>/voicecast-save 12</code>, <code>/voicecast-save 12 wav</code></div>',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'voicecast-lang',
        aliases: ['multicast-lang'],
        callback: (_args, value) => {
            const v = String(value ?? '').trim().toLowerCase();
            const map = { display: 'display', screen: 'display', '화면': 'display', original: 'original', '원문': 'original', translate: 'translate', '번역': 'translate' };
            if (!v) cycleVoiceLang();
            else if (map[v]) setVoiceLang(map[v]);
            else { getSettings().translateTo = String(value).trim(); setVoiceLang('translate'); syncTranslateUI(); }
            return voiceLangLabel();
        },
        helpString: '<div>음성 언어 바꾸기. <code>/voicecast-lang</code> (순서대로 전환), <code>/voicecast-lang 원문</code>, <code>/voicecast-lang 화면</code>, <code>/voicecast-lang English</code> (그 언어로 AI 번역)</div>',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'voicecast-stop',
        aliases: ['multicast-stop'],
        callback: () => { stopPlayback(); return ''; },
        helpString: '<div>MultiCast TTS 재생을 멈춰요.</div>',
    }));
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Public API for other extensions: window.MultiCastTTS (apiVersion 1)
// Keep its shape stable — other extensions depend on it. Add things; don't rename or remove.
// ---------------------------------------------------------------------------

const API_VERSION = 1;
const apiListeners = new Map(); // type -> Set(fn)
const autoHolds = new Set();    // reasons another extension holds auto play (e.g. 'call')
const quickActions = new Map(); // id -> { id, icon, label, hint, run }
let apiActive = false;
let apiMessageId = null;
let apiIdleTimer = null;

function emitApi(type, detail) {
    try { document.dispatchEvent(new CustomEvent(`multicast:${type}`, { detail })); } catch { /* ignore */ }
    for (const fn of apiListeners.get(type) ?? []) {
        try { fn(detail); } catch (e) { console.warn(LOG, `listener for ${type} failed`, e); }
    }
}

function apiSetPlaying(messageId) {
    clearTimeout(apiIdleTimer);
    apiMessageId = messageId ?? null;
    if (apiActive) return;
    apiActive = true;
    emitApi('playstart', { messageId: apiMessageId });
}

function apiSetIdle(reason) {
    clearTimeout(apiIdleTimer);
    if (!apiActive) return;
    apiActive = false;
    const messageId = apiMessageId;
    apiMessageId = null;
    emitApi('playend', { messageId, reason });
}

/** A short grace so going on to the next message (이어 듣기) doesn't flicker end → start. */
function apiSetIdleSoon(reason) {
    clearTimeout(apiIdleTimer);
    apiIdleTimer = setTimeout(() => {
        if (playingMessageId === null && !(currentAudio && !currentAudio.paused)) apiSetIdle(reason);
    }, 1200);
}

function apiCastEntry(e, scope, botKey) {
    const names = String(e.names ?? '').split(',').map(n => n.trim()).filter(Boolean)
        .map(n => (n.toLowerCase() === '{{user}}' ? (SillyTavern.getContext().name1 || n) : n));
    return {
        id: e.id,
        name: names[0] ?? '',
        aliases: names.slice(1),
        gender: e.gender === 'm' || e.gender === 'f' ? e.gender : 'u',
        voiceId: e.voiceId || '',
        voiceName: e.voiceId ? voiceName(e.voiceId) : '',
        alwaysTags: String(e.alwaysTags ?? '').split(',').map(t => t.trim().replace(/^\[|\]$/g, '')).filter(Boolean),
        accent: cleanAccent(e.accent),
        actingNote: String(e.actingNote ?? ''),
        isUser: !!e.autoUser || names.some(n => n === SillyTavern.getContext().name1),
        scope,
        botKey: botKey ?? null,
        temper: TEMPERS[e.temper] ? e.temper : '',
        range: Number(e.range) >= 1 && Number(e.range) <= 5 ? Number(e.range) : null,
    };
}

// 'castchange' { scope: 'bot' | 'global', botKey }: fired (debounced) after a cast row is added, removed or changed.
// Every cast edit goes through save(), so compare each list with how it looked last time instead of hooking each edit.
// var (not let): save() can run before this part of the file is reached
var castSigs = null;
var castChangeTimer = null;
function castSignatures() {
    const s = getSettings();
    const sigs = { global: JSON.stringify(s.cast ?? []) };
    for (const [key, list] of Object.entries(s.castByBot ?? {})) sigs[`bot:${key}`] = JSON.stringify(list ?? []);
    return sigs;
}
function queueCastChangeCheck() {
    clearTimeout(castChangeTimer);
    castChangeTimer = setTimeout(() => {
        let now;
        try { now = castSignatures(); } catch { return; }
        const before = castSigs;
        castSigs = now;
        if (!before) return; // first look: nothing to compare with yet
        for (const k of new Set([...Object.keys(before), ...Object.keys(now)])) {
            if (before[k] === now[k]) continue;
            if (k === 'global') emitApi('castchange', { scope: 'global', botKey: null });
            else emitApi('castchange', { scope: 'bot', botKey: k.slice(4) });
        }
    }, 300);
}

/** Bundled + my own sound effects another extension may use (🔞 ones only while 🔞 성인 효과음 is on). */
function apiListSfx() {
    const out = [];
    for (const c of customSfxLibrary()) {
        const id = c.files[0].slice(CUSTOM_SFX_PREFIX.length);
        const meta = (getSettings().customSfx ?? []).find(x => String(x.id) === String(id));
        out.push({ name: String(meta?.name || c.words[0] || id), words: c.words.slice(), mine: true });
    }
    if (getSettings().sfxLocal !== false) {
        for (const e of SFX_LIBRARY) if (e.files.length) out.push({ name: e.files[0], words: e.words.map(w => w.replace(/^~/, '')), mine: false });
    }
    return out;
}

/** The sound MultiCast would play for a tag like "[door slam]": { blob, loop } or null. */
async function apiSfxAudio(tagText) {
    const found = localSfxFor({ type: 'sfx', text: String(tagText ?? '').replace(/[[\]]/g, ' ') });
    if (!found) return null;
    const key = SFX_KEY_PREFIX + found;
    if (isBlockedAdultKey(key)) return null;
    try {
        if (found.startsWith(CUSTOM_SFX_PREFIX)) {
            const blob = await getCustomSfxStore()?.getItem(found.slice(CUSTOM_SFX_PREFIX.length));
            return blob instanceof Blob ? { blob, loop: isLoopSfxKey(key) } : null;
        }
        const res = await fetch(SFX_BASE + encodeURIComponent(found) + '.mp3');
        if (!res.ok) return null;
        return { blob: await res.blob(), loop: false };
    } catch (e) {
        console.warn(LOG, 'sfxAudio failed', e);
        return null;
    }
}

window.MultiCastTTS = Object.freeze({
    apiVersion: API_VERSION,
    /** true while MultiCast is playing (a message, a single line, or between lines of the same message). */
    isPlaying: () => apiActive,
    /** message id being played, or null */
    playingMessageId: () => apiMessageId,
    /** Stop whatever MultiCast is playing. */
    stop: () => stopPlayback(),
    /** Hold auto play / 이어 듣기 until released (e.g. during a call). Reasons stack; nothing already playing is stopped. */
    holdAutoPlay: (reason = 'external') => { autoHolds.add(String(reason)); },
    releaseAutoPlay: (reason = 'external') => { autoHolds.delete(String(reason)); },
    isAutoPlayHeld: () => autoHolds.size > 0,
    /**
     * Cast rows with stable ids. scope: 'current' (this bot + shared, default) or 'all' (every bot + shared).
     * Returns plain copies — changing them changes nothing in MultiCast.
     */
    getCast: ({ scope = 'current' } = {}) => {
        const s = getSettings();
        const out = [];
        if (scope === 'all') {
            for (const [key, list] of Object.entries(s.castByBot ?? {})) for (const e of list ?? []) out.push(apiCastEntry(e, 'bot', key));
        } else {
            const bot = currentBot();
            for (const e of getBotCast() ?? []) out.push(apiCastEntry(e, 'bot', bot?.key));
        }
        for (const e of s.cast ?? []) out.push(apiCastEntry(e, 'global', null));
        return out.filter(e => e.id && e.name);
    },
    /** Is MultiCast turned on (사용)? */
    isEnabled: () => !!getSettings().enabled,
    /** Is 듣는 방식 = 새 답변 자동으로 듣기? (holdAutoPlay is separate: see isAutoPlayHeld) */
    isAutoPlayOn: () => !!getSettings().autoPlay,
    /** Sound effects that can be used: [{ name, words: string[], mine: boolean }] (mine = the user's own sound). */
    listSfx: () => apiListSfx(),
    /** Sound for a tag text like "[door slam]" → Promise<{ blob: Blob, loop: boolean } | null>. loop = the user marked it 🔁. */
    sfxAudio: (tagText) => apiSfxAudio(tagText),
    /** '효과음을 대사랑 겹쳐서 재생' setting. */
    sfxOverlay: () => !!getSettings().sfxOverlay,
    /**
     * Voice settings MultiCast uses to make a line → { model, stability, similarity, style, speed, playbackRate }.
     * Pass { speaker } to get that character's own values (cast row overrides / emotional range).
     * style and speed are what MultiCast sends (ElevenLabs defaults: 0 and 1); playbackRate is its 재생 속도,
     * applied only while playing (not baked into the file).
     */
    getVoiceSettings: ({ speaker = '' } = {}) => {
        const s = getSettings();
        const v = voiceSettingsFor(speaker ? { speaker: String(speaker) } : null);
        let stability = Number(v.stability);
        if (modelInfo(s.model).snapStability) stability = [0, 0.5, 1].reduce((a, b) => (Math.abs(b - stability) < Math.abs(a - stability) ? b : a));
        return { model: String(s.model || ''), stability, similarity: Number(v.similarity), style: 0, speed: 1, playbackRate: Number(s.rate) || 1 };
    },
    /**
     * Volumes (multipliers, 1 = 100%) → { master, character, sfx, sfxOverlay, sfxLoop }.
     * Pass { speaker } for that character's volume. A sound effect that takes its own turn plays at master × sfx;
     * one layered under the voices (겹쳐 재생) at master × sfxOverlay; a 🔁 loop at master × sfxLoop.
     * character and sfx already include 목소리 크기 자동 맞춤 (a factor of 1 or less) when it is on.
     */
    getVolumes: ({ speaker = '' } = {}) => {
        const m = Number(getSettings().volume);
        return {
            master: Number.isNaN(m) ? 1 : Math.max(0, m),
            character: speaker ? castVolumeFor({ speaker: String(speaker) }) : 1,
            sfx: castVolumeFor({ speaker: 'SFX', type: 'sfx' }),
            sfxOverlay: 0.85,
            sfxLoop: 0.3,
        };
    },
    /** Listen: 'playstart' { messageId } · 'playend' { messageId, reason: 'done' | 'stopped' | 'error' } · 'castchange' { scope: 'bot' | 'global', botKey }. Also fired on document as 'multicast:<type>'. */
    on: (type, fn) => {
        if (typeof fn !== 'function') return;
        if (!apiListeners.has(type)) apiListeners.set(type, new Set());
        apiListeners.get(type).add(fn);
    },
    off: (type, fn) => { apiListeners.get(type)?.delete(fn); },
    /** Add a row to MultiCast's 요술봉 quick menu, e.g. { id: 'phone', icon: 'fa-mobile-screen', label: '📱 폰 열기', run() {} }. Same id replaces. */
    addQuickAction: (action) => {
        if (!action || !action.id || typeof action.run !== 'function') return false;
        const icon = /^fa-[a-z0-9-]+$/.test(String(action.icon ?? '')) ? action.icon : 'fa-puzzle-piece';
        quickActions.set(String(action.id), { id: String(action.id), icon, label: String(action.label ?? action.id), hint: String(action.hint ?? ''), run: action.run });
        renderQuickStrip();
        return true;
    },
    removeQuickAction: (id) => { const had = quickActions.delete(String(id)); renderQuickStrip(); return had; },
});

jQuery(async () => {
    const { eventSource, event_types } = SillyTavern.getContext();
    getSettings();

    $('#extensions_settings2').append(drawerHtml());
    $(document.body).append(settingsHtml());
    bindSettingsUI();
    bindSettingsWindow();
    renderVoiceSelects();
    addDefaultPreviewButtons();

    injectButtons();
    applyQuickButtons();
    buildPlayer();
    loadIndex(); // so ⏮/⏭ know right away which messages already have audio
    watchChatForLineButtons();
    refreshLineButtons();
    setupHoldToPlay();
    // capture phase: a ▶ inside a translator's <summary> must not fold/unfold it
    document.addEventListener('click', (e) => {
        const btn = e.target?.closest?.(`.${LINE_BTN}`);
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const messageId = Number(btn.closest('.mes')?.getAttribute('mesid'));
        if (!Number.isNaN(messageId)) playScriptLine(messageId, Number(btn.dataset.line));
    }, true);
    $(document).on('click', '.vc_play_btn', onButtonClick);
    $(document).on('click', '.vc_edit_btn', onEditButtonClick);
    $(document).on('click', '.vc_skip', (e) => { e.stopPropagation(); skipLine(Number($(e.currentTarget).data('d')) || 1); });
    $(document).on('click', '.vc_status', (e) => { e.stopPropagation(); stopPlayback(); });

    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, onCharacterMessageRendered);
    if (event_types.USER_MESSAGE_RENDERED) eventSource.on(event_types.USER_MESSAGE_RENDERED, onQrMessageRendered);
    // the instruction depends on several settings (효과음, 성인, 내 효과음…) → refresh it right before each reply
    if (event_types.GENERATION_STARTED) eventSource.on(event_types.GENERATION_STARTED, updateInlinePrompt);
    eventSource.on(event_types.CHAT_CHANGED, () => {
        stopPlayback();
        setTimeout(injectButtons, 100);
        setTimeout(markAllScriptButtons, 400);
        ensureBotCast();
        renderCastList();
        renderCustomSfxList(); // "누구 소리" is kept per bot
        updateSoloUI();
        updateInlinePrompt();
        setTimeout(() => document.querySelectorAll('#chat .mes .mes_text').forEach(hideVoiceTagText), 300);
        // the bot's linked persona can be applied right after this event
        setTimeout(() => { ensureBotCast(); renderCastList(); renderListenList(); }, 800);
    });
    if (event_types.PERSONA_CHANGED) {
        eventSource.on(event_types.PERSONA_CHANGED, () => { ensureBotCast(); renderCastList(); });
    }
    eventSource.on(event_types.MORE_MESSAGES_LOADED, injectButtons);
    eventSource.on(event_types.MESSAGE_SWIPED, (id) => { if (playingMessageId === Number(id)) stopPlayback(); });
    eventSource.on(event_types.APP_READY, () => {
        loadVoices(false).catch(() => {});
        addWandItem();
        if (getSettings().soundPluginSeen) probeSoundPlugin().catch(() => {});
    });
    addWandItem();
    // Reload voices when the ElevenLabs key is set/changed from the key button
    for (const ev of [event_types.SECRET_WRITTEN, event_types.SECRET_ROTATED, event_types.SECRET_DELETED]) {
        if (!ev) continue;
        eventSource.on(ev, (key) => {
            if (key === 'api_key_elevenlabs') loadVoices(ev === event_types.SECRET_WRITTEN).catch(() => {});
            if (key === 'api_key_huggingface' && getSettings().soundPluginSeen) probeSoundPlugin().catch(() => {});
        });
    }

    try {
        registerCommands();
    } catch (e) {
        console.warn(LOG, 'slash command registration failed', e);
    }

    console.log(LOG, 'loaded');
    // other extensions loaded earlier can wait for this (window.MultiCastTTS is already there)
    try { castSigs = castSignatures(); } catch { /* ignore */ }
    emitApi('ready', { apiVersion: API_VERSION });
});
