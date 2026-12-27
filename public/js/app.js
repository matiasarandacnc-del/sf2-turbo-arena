import { compilePower } from './powerCompiler.js';
import { analyzeFullBodyPhoto, createSamplePhotoDataUrl, describeColorEs } from './photoAnalyzer.js';
import { processMasterSprite, processGeminiSpriteSheet } from './spriteProcessor.js';
import { buildAdaptiveSF2SpriteSheet, PHYSIQUE_LABELS } from './sf2RecolorEngine.js';
import { CharacterPreview2D } from './preview2d.js';
import { Arena2D } from './arena2d.js';
import { CombatEngine } from './combatEngine.js';
import { sound } from './sound.js';

const STORAGE_KEY = 'sf2_turbo_my_fighter_v4';
const DEFAULT_RIVAL_SHEET = '/assets/rival_demo_raw.jpg';
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 760;

// DOM refs
const creatorScreen = document.getElementById('creator-screen');
const lobbyScreen = document.getElementById('lobby-screen');
const arenaScreen = document.getElementById('arena-screen');

const deviceBadge = document.getElementById('device-badge');
const photoInput = document.getElementById('photo-input');
const photoPreview = document.getElementById('photo-preview');
const btnDemoPhoto = document.getElementById('btn-demo-photo');
const detectedTraitsBar = document.getElementById('detected-traits-bar');
const fighterNameInput = document.getElementById('fighter-name');
const fighterPhysiqueInput = document.getElementById('fighter-physique');
const heightSlider = document.getElementById('height-slider');
const weightSlider = document.getElementById('weight-slider');
const heightVal = document.getElementById('height-val');
const weightVal = document.getElementById('weight-val');
const powerDescInput = document.getElementById('power-desc');
const btnLockFighter = document.getElementById('btn-lock-fighter');

// Editable color pickers
const colSkin = document.getElementById('col-skin');
const colHair = document.getElementById('col-hair');
const colTop = document.getElementById('col-top');
const colPants = document.getElementById('col-pants');
const colShoes = document.getElementById('col-shoes');

// Optional Gemini AI controls
const aiStatusPill = document.getElementById('ai-status-pill');
const aiKeyBox = document.getElementById('ai-key-box');
const geminiKeyInput = document.getElementById('gemini-key-input');
const btnSaveKey = document.getElementById('btn-save-key');
const btnGenMaster = document.getElementById('btn-gen-master');
const btnGenSheet = document.getElementById('btn-gen-sheet');
const btnGenerateAi = document.getElementById('btn-generate-ai');
const aiProgress = document.getElementById('ai-progress');
const spriteSourceBadge = document.getElementById('sprite-source-badge');
const sheetThumbWrap = document.getElementById('sheet-thumb-wrap');
const sheetThumbImg = document.getElementById('sheet-thumb-img');
const serialLoginInput = document.getElementById('serial-login-input');
const btnSerialLogin = document.getElementById('btn-serial-login');
const userSerialPill = document.getElementById('user-serial-pill');
const btnSendAgentQueue = document.getElementById('btn-send-agent-queue');
const btnCopyGeminiPrompt = document.getElementById('btn-copy-gemini-prompt');
const externalSheetInput = document.getElementById('external-sheet-input');
const externalSheetStatus = document.getElementById('external-sheet-status');

const cpName = document.getElementById('cp-name');
const cpBadge = document.getElementById('cp-badge');
const cpDmg = document.getElementById('cp-dmg');
const cpSpd = document.getElementById('cp-spd');
const cpCost = document.getElementById('cp-cost');
const cpEff = document.getElementById('cp-eff');
const cpCard = document.getElementById('compiled-power-card');

const lobbyPortrait = document.getElementById('lobby-portrait');
const lobbyName = document.getElementById('lobby-name');
const lobbySerial = document.getElementById('lobby-serial');
const lobbyDevice = document.getElementById('lobby-device');
const lobbyPower = document.getElementById('lobby-power');
const lobbyPowerDesc = document.getElementById('lobby-power-desc');
const btnResetFighter = document.getElementById('btn-reset-fighter');
const btnPlayCpu = document.getElementById('btn-play-cpu');

const btnCreateRoom = document.getElementById('btn-create-room');
const roomWaitingBox = document.getElementById('room-waiting-box');
const roomCodeDisplay = document.getElementById('room-code-display');
const roomLanUrl = document.getElementById('room-lan-url');
const btnCopyLink = document.getElementById('btn-copy-link');
const btnCancelRoom = document.getElementById('btn-cancel-room');
const joinCodeInput = document.getElementById('join-code-input');
const btnJoinRoom = document.getElementById('btn-join-room');
const lobbyError = document.getElementById('lobby-error');

const touchLayer = document.getElementById('touch-layer');
const hudPingEl = document.getElementById('hud-ping');
const btnLobbyControls = document.getElementById('btn-lobby-controls');
const btnArenaControls = document.getElementById('btn-arena-controls');
const btnToggleFilter = document.getElementById('btn-toggle-filter');
const btnToggleTouch = document.getElementById('btn-toggle-touch');
const btnMute = document.getElementById('btn-mute');
const btnExitArena = document.getElementById('btn-exit-arena');
const controlsHintEl = document.getElementById('controls-hint');
const controlsModal = document.getElementById('controls-modal');
const keybindListEl = document.getElementById('keybind-list');
const btnCloseControls = document.getElementById('btn-close-controls');
const btnDoneControls = document.getElementById('btn-done-controls');
const btnResetControls = document.getElementById('btn-reset-controls');
const btnPresetWasd = document.getElementById('btn-preset-wasd');
const btnPresetArrows = document.getElementById('btn-preset-arrows');
const centerBanner = document.getElementById('center-banner');
const bannerMain = document.getElementById('banner-main');
const bannerSub = document.getElementById('banner-sub');
const matchOverActions = document.getElementById('match-over-actions');
const btnRematch = document.getElementById('btn-rematch');
const btnBackLobby = document.getElementById('btn-back-lobby');

deviceBadge.textContent = isMobile ? '📱 Modo Celular' : '🖥️ Modo PC';

let currentUploadedPhotoDataUrl = null;
let currentRawMasterDataUrl = null;
let serverHasGeminiKey = false;
let rebuildTimer = null;
let queuePollTimer = null;

// Creator draft state
let draftFighter = {
  id: 'me_' + Math.random().toString(36).slice(2, 9),
  serial: null,
  name: 'MATÍAS',
  device: isMobile ? 'MÓVIL' : 'PC',
  physique: 'atletico',
  traits: { heightScale: 1.0, widthScale: 1.0, heightCm: 177, weightKg: 76 },
  spriteSource: 'sf2_adapted',
  spriteSheetUrl: null,
  spriteSheetDataUrl: null,
  masterSpriteDataUrl: null,
  colors: { skin: '#e0ac84', hair: '#2a1d17', top: '#f1f5f9', accent: '#38bdf8', pants: '#7cb0dc', shoes: '#f8fafc' },
  portrait: null,
  power: compilePower(powerDescInput.value)
};

let myLockedFighter = null;
let preview2d = null;
let arena2d = null;
let engine = null;
let animFrameId = null;
let mode = 'cpu';
let ws = null;
let activeRoomCode = null;
let lanBaseUrl = window.location.origin;
let latestRemoteInput = { left: false, right: false, jump: false, block: false, punch: false, kick: false, special: false };
let latestGuestSnapshot = null;
let guestRenderState = null;
let lastSyncSent = 0;
let lastInputKeepalive = 0;
let pingTimer = null;
let lastInputMask = 0;

const localInput = { left: false, right: false, jump: false, block: false, punch: false, kick: false, special: false };

function showScreen(name) {
  creatorScreen.classList.toggle('hidden', name !== 'creator');
  lobbyScreen.classList.toggle('hidden', name !== 'lobby');
  arenaScreen.classList.toggle('hidden', name !== 'arena');
}

function syncColorPickers(colors) {
  colSkin.value = colors.skin;
  colHair.value = colors.hair;
  colTop.value = colors.top;
  colPants.value = colors.pants;
  colShoes.value = colors.shoes;
}

function updateTraitsReadout() {
  const t = draftFighter.traits;
  const c = draftFighter.colors;
  const physLabel = PHYSIQUE_LABELS[draftFighter.physique] || 'Atlético';
  detectedTraitsBar.innerHTML =
    `📏 <strong>${(t.heightCm / 100).toFixed(2)}m</strong> · ` +
    `⚖️ <strong>${t.weightKg}kg · ${physLabel}</strong><br/>` +
    `👕 Remera: <strong>${describeColorEs(c.top)}</strong> · ` +
    `👖 Pantalón: <strong>${describeColorEs(c.pants)}</strong> · ` +
    `👟 Calzado: <strong>${describeColorEs(c.shoes)}</strong>`;
  detectedTraitsBar.classList.remove('hidden');
}

async function rebuildAdaptiveSF2Sprite(uploadToServer = true) {
  spriteSourceBadge.textContent = '⏳ Adaptando sprite SF2...';
  try {
    const built = await buildAdaptiveSF2SpriteSheet({
      physique: draftFighter.physique,
      colors: draftFighter.colors,
      powerColor: draftFighter.power?.color || '#38bdf8',
      uploadToServer
    });
    draftFighter.spriteSheetDataUrl = built.dataUrl;
    if (built.url) draftFighter.spriteSheetUrl = built.url;
    draftFighter.portrait = built.portrait;
    draftFighter.spriteSource = 'sf2_adapted';
    draftFighter.masterSpriteDataUrl = null;

    spriteSourceBadge.textContent = '🕹️ Sprite SF2 Adaptado a Tu Foto';
    sheetThumbImg.src = built.dataUrl;
    sheetThumbWrap.classList.remove('hidden');
    await preview2d?.updateFighter(draftFighter);
  } catch (err) {
    console.error('Error building adaptive SF2 sprite:', err);
  }
}

function scheduleRebuild(upload = false) {
  updateTraitsReadout();
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => rebuildAdaptiveSF2Sprite(upload), 90);
}

function refreshPowerPreview(recolorSprite = true) {
  draftFighter.power = compilePower(powerDescInput.value);
  const p = draftFighter.power;
  cpName.textContent = p.name;
  cpName.style.color = p.color;
  cpBadge.textContent = `${p.elementLabel} · ${p.archetypeLabel}`;
  cpDmg.textContent = String(p.damage);
  cpSpd.textContent = String(p.speed);
  cpCost.textContent = `${p.energyCost}%`;
  cpEff.textContent = p.effectShort;
  cpCard.style.borderColor = p.color;
  if (recolorSprite && draftFighter.spriteSource !== 'gemini') {
    scheduleRebuild(false);
  } else if (preview2d) {
    preview2d.updateFighter(draftFighter);
  }
}

function resizePhotoForAI(img) {
  const maxDim = 960;
  const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

function processPhotoDataUrl(dataUrl, uploadToServer = true) {
  photoPreview.src = dataUrl;
  const img = new Image();
  img.onload = async () => {
    currentUploadedPhotoDataUrl = resizePhotoForAI(img);
    currentRawMasterDataUrl = null;

    const analyzed = analyzeFullBodyPhoto(img);
    draftFighter.physique = analyzed.physique;
    draftFighter.colors = analyzed.colors;
    draftFighter.traits = {
      heightCm: analyzed.traits.heightCm,
      weightKg: analyzed.traits.weightKg,
      heightScale: analyzed.traits.heightScale,
      widthScale: analyzed.traits.widthScale
    };

    // Update UI controls to reflect auto-detected height, build, and clothing colors
    fighterPhysiqueInput.value = analyzed.physique;
    heightSlider.value = String(Math.round(analyzed.traits.heightScale * 100));
    weightSlider.value = String(Math.round(analyzed.traits.widthScale * 100));
    heightVal.textContent = `${(analyzed.traits.heightCm / 100).toFixed(2)}m`;
    weightVal.textContent = `${analyzed.traits.weightKg}kg`;
    syncColorPickers(analyzed.colors);
    updateTraitsReadout();

    // Instantly build the real Capcom Street Fighter II sprite sheet adapted to the photo!
    await rebuildAdaptiveSF2Sprite(uploadToServer);
    preview2d?.triggerPose('punch');
  };
  img.src = dataUrl;
}

photoInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => processPhotoDataUrl(reader.result, true);
  reader.readAsDataURL(file);
});

btnDemoPhoto.addEventListener('click', () => {
  processPhotoDataUrl(createSamplePhotoDataUrl('street'), false);
});

fighterNameInput.addEventListener('input', () => {
  draftFighter.name = fighterNameInput.value.trim().toUpperCase() || 'LUCHADOR';
});

fighterPhysiqueInput.addEventListener('change', () => {
  draftFighter.physique = fighterPhysiqueInput.value;
  scheduleRebuild(true);
});

heightSlider.addEventListener('input', () => {
  const scale = Number(heightSlider.value) / 100;
  draftFighter.traits.heightScale = scale;
  draftFighter.traits.heightCm = Math.round(177 * scale);
  heightVal.textContent = `${(draftFighter.traits.heightCm / 100).toFixed(2)}m`;
  updateTraitsReadout();
  preview2d?.updateFighter(draftFighter);
});

weightSlider.addEventListener('input', () => {
  const scale = Number(weightSlider.value) / 100;
  draftFighter.traits.widthScale = scale;
  draftFighter.traits.weightKg = Math.round(76 * scale * scale);
  weightVal.textContent = `${draftFighter.traits.weightKg}kg`;
  updateTraitsReadout();
  preview2d?.updateFighter(draftFighter);
});

[
  [colSkin, 'skin'],
  [colHair, 'hair'],
  [colTop, 'top'],
  [colPants, 'pants'],
  [colShoes, 'shoes']
].forEach(([input, key]) => {
  input.addEventListener('input', () => {
    draftFighter.colors[key] = input.value;
    scheduleRebuild(false);
  });
  input.addEventListener('change', () => {
    draftFighter.colors[key] = input.value;
    scheduleRebuild(true);
  });
});

powerDescInput.addEventListener('input', () => refreshPowerPreview(true));

document.querySelectorAll('.chip[data-power]').forEach((chip) => {
  chip.addEventListener('click', () => {
    powerDescInput.value = chip.dataset.power;
    refreshPowerPreview(true);
  });
});

document.querySelectorAll('.pose-btn[data-pose]').forEach((btn) => {
  btn.addEventListener('click', () => preview2d?.triggerPose(btn.dataset.pose));
});

// ================= EXTERNAL 6-POSE SPRITE SHEET IMPORT (GEMINI WEB / CHATGPT) =================
function buildCopyableGeminiPrompt() {
  const powerTxt = (draftFighter.power?.description || 'lanza un rayo de energía azul').trim();
  return [
    'Transforma a la persona de la foto adjunta en una hoja de sprites 2D de videojuego de pelea arcade estilo Super Street Fighter II Turbo (1992 Capcom, proporciones fieles al cuerpo real de la foto —respetando si es delgado, atlético, musculoso o robusto/con panza—, contornos negros definidos y sombreado pixel-art suave).',
    'Mantén 100% reconocible su cara, peinado, lentes/gorra/casco si tiene, contextura física exacta, uniforme/ropa y calzado de la foto.',
    '',
    'REGLAS ESTRICTAS DE FORMATO (MUY IMPORTANTE):',
    '- Imagen horizontal relación 3:2 con EXACTAMENTE 3 columnas x 2 filas (6 poses de cuerpo completo en total).',
    '- FONDO 100% VERDE CHROMA PURO, LISO Y UNIFORME (#00FF00) en toda la imagen.',
    '- SIN líneas de cuadrícula, SIN marcos, SIN texto, SIN números, SIN sombras en el piso, SIN escenario detrás.',
    '- Las 6 poses deben mirar TODAS HACIA LA DERECHA, tener la misma altura y escala, con margen verde libre alrededor de cada pose y los pies alineados abajo en cada fila:',
    '  1) Arriba-Izquierda: Pose de GUARDIA de pelea (rodillas flexionadas, puños arriba).',
    '  2) Arriba-Centro: Pose de CAMINAR / BLOQUEO defensivo avanzando.',
    '  3) Arriba-Derecha: PUÑETAZO fuerte con el brazo extendido hacia la derecha.',
    '  4) Abajo-Izquierda: PATADA alta de artes marciales extendida hacia la derecha.',
    `  5) Abajo-Centro: Pose de PODER ESPECIAL hacia la derecha (estilo Hadouken / ataque especial acorde a: "${powerTxt}").`,
    '  6) Abajo-Derecha: Pose de DAÑO RECIBIDO / retrocediendo hacia atrás por un golpe.'
  ].join('\n');
}

btnCopyGeminiPrompt.addEventListener('click', async () => {
  const promptText = buildCopyableGeminiPrompt();
  try {
    await navigator.clipboard.writeText(promptText);
    btnCopyGeminiPrompt.textContent = '✅ ¡Prompt Copiado!';
    externalSheetStatus.textContent = '✅ Prompt copiado. Pegalo en gemini.google.com junto a tu foto, descargá la imagen 3x2 y subila con "📥 Subir Hoja 6 Poses".';
    externalSheetStatus.classList.remove('hidden');
    setTimeout(() => { btnCopyGeminiPrompt.textContent = '📋 Copiar Prompt Gemini'; }, 2400);
  } catch {
    window.prompt('Copiá este prompt para pegar en Gemini:', promptText);
  }
});

// ================= USER SERIAL & INSTINCT QUEUE POLLING =================
function updateSerialPill(serial) {
  if (serial) {
    draftFighter.serial = serial;
    userSerialPill.textContent = `🔑 ${serial}`;
    userSerialPill.classList.add('ready');
    serialLoginInput.value = serial;
  } else {
    userSerialPill.textContent = '🔑 Sin Serial';
    userSerialPill.classList.remove('ready');
  }
}

function stopQueuePolling() {
  if (queuePollTimer) {
    clearInterval(queuePollTimer);
    queuePollTimer = null;
  }
}

async function applyIncomingAgentSheet(serial, rawUrl) {
  stopQueuePolling();
  externalSheetStatus.classList.remove('hidden');
  externalSheetStatus.textContent = `✂️ ¡Llegó tu hoja de 6 poses para ${serial}! Recortando fondo verde automáticamente...`;

  const processed = await processGeminiSpriteSheet(rawUrl, true);
  draftFighter.serial = serial;
  draftFighter.spriteSource = 'gemini';
  draftFighter.spriteSheetDataUrl = processed.dataUrl;
  draftFighter.spriteSheetUrl = processed.url || rawUrl;
  draftFighter.masterSpriteDataUrl = null;
  if (processed.portrait) draftFighter.portrait = processed.portrait;

  // Confirm clean transparent PNG on server so this serial is ready on all devices!
  try {
    await fetch(`/api/users/${encodeURIComponent(serial)}/confirm-clean`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spriteSheetUrl: draftFighter.spriteSheetUrl,
        portrait: draftFighter.portrait
      })
    });
  } catch {}

  spriteSourceBadge.textContent = `✨ Hoja 6 Poses (${serial})`;
  sheetThumbImg.src = processed.dataUrl;
  sheetThumbWrap.classList.remove('hidden');
  await preview2d?.updateFighter(draftFighter);
  preview2d?.triggerPose('special');

  // If user already locked fighter, keep lobby synced too
  if (myLockedFighter && myLockedFighter.serial === serial) {
    myLockedFighter.spriteSheetUrl = draftFighter.spriteSheetUrl;
    myLockedFighter.spriteSource = 'gemini';
    myLockedFighter.portrait = draftFighter.portrait;
    populateLobby();
  }

  externalSheetStatus.textContent = `✅ ¡Listo! Tu luchador ${serial} fue recibido desde la cola de agente y recortado. ¡Ya podés pelear!`;
}

function startQueuePolling(serial) {
  stopQueuePolling();
  queuePollTimer = setInterval(async () => {
    try {
      const resp = await fetch(`/api/users/${encodeURIComponent(serial)}`);
      if (!resp.ok) return;
      const json = await resp.json();
      const rec = json.record;
      if (!rec) return;

      if (rec.queueStatus === 'awaiting_chroma' && rec.rawAgentSheetUrl) {
        await applyIncomingAgentSheet(serial, rec.rawAgentSheetUrl);
      } else if (rec.queueStatus === 'ready' && rec.fighter?.spriteSource === 'gemini' && rec.fighter?.spriteSheetUrl) {
        stopQueuePolling();
        draftFighter.spriteSource = 'gemini';
        draftFighter.spriteSheetUrl = rec.fighter.spriteSheetUrl;
        draftFighter.spriteSheetDataUrl = null;
        if (rec.fighter.portrait) draftFighter.portrait = rec.fighter.portrait;
        spriteSourceBadge.textContent = `✨ Hoja 6 Poses (${serial})`;
        sheetThumbImg.src = rec.fighter.spriteSheetUrl;
        sheetThumbWrap.classList.remove('hidden');
        await preview2d?.updateFighter(draftFighter);
        externalSheetStatus.textContent = `✅ ¡Tu luchador ${serial} ya está listo!`;
      }
    } catch {}
  }, 3000);
}

btnSendAgentQueue.addEventListener('click', async () => {
  if (!currentUploadedPhotoDataUrl) {
    externalSheetStatus.textContent = '❌ Primero subí tu foto de cuerpo completo en el paso 1.';
    externalSheetStatus.classList.remove('hidden');
    return;
  }
  btnSendAgentQueue.disabled = true;
  externalSheetStatus.classList.remove('hidden');
  externalSheetStatus.textContent = '⏳ Registrando tu serial y subiendo foto a la cola de Instinct (/agente)...';

  try {
    draftFighter.name = fighterNameInput.value.trim().toUpperCase() || 'LUCHADOR';
    const resp = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serial: draftFighter.serial || undefined,
        fighter: { ...draftFighter, spriteSheetDataUrl: null, masterSpriteDataUrl: null },
        photoDataUrl: currentUploadedPhotoDataUrl,
        enqueueForAgent: true
      })
    });
    const json = await resp.json();
    if (!resp.ok || !json.ok) throw new Error(json.error || 'No se pudo enviar a la cola.');

    updateSerialPill(json.serial);
    externalSheetStatus.innerHTML =
      `⏳ <strong>Serial ${json.serial} en cola</strong> — Ya está visible en <a href="/agente" target="_blank" style="color:#facc15;font-weight:800;">/agente</a> para Instinct. Apenas suba tus 6 poses, aparecerán acá automáticamente.`;
    startQueuePolling(json.serial);
  } catch (err) {
    externalSheetStatus.textContent = `❌ ${err.message}`;
  } finally {
    btnSendAgentQueue.disabled = false;
  }
});

btnSerialLogin.addEventListener('click', async () => {
  const code = serialLoginInput.value.trim().toUpperCase();
  if (code.length < 4) {
    externalSheetStatus.textContent = '❌ Ingresá un serial válido (ej: SF-4821).';
    externalSheetStatus.classList.remove('hidden');
    return;
  }
  try {
    const resp = await fetch(`/api/users/${encodeURIComponent(code)}`);
    const json = await resp.json();
    if (!resp.ok || !json.ok) throw new Error(json.error || 'Serial no encontrado.');

    const rec = json.record;
    const f = rec.fighter;
    draftFighter = {
      ...draftFighter,
      ...f,
      serial: rec.serial,
      spriteSheetDataUrl: null,
      masterSpriteDataUrl: null
    };
    updateSerialPill(rec.serial);
    fighterNameInput.value = draftFighter.name || 'LUCHADOR';
    fighterPhysiqueInput.value = draftFighter.physique || 'atletico';
    if (draftFighter.power?.description) {
      powerDescInput.value = draftFighter.power.description;
      refreshPowerPreview(false);
    }
    if (draftFighter.colors) syncColorPickers(draftFighter.colors);

    if (rec.queueStatus === 'awaiting_chroma' && rec.rawAgentSheetUrl) {
      await applyIncomingAgentSheet(rec.serial, rec.rawAgentSheetUrl);
      return;
    }

    if (rec.queueStatus === 'pending_sprite') {
      externalSheetStatus.classList.remove('hidden');
      externalSheetStatus.textContent = `⏳ Serial ${rec.serial} cargado — todavía esperando hoja de 6 poses en /agente...`;
      startQueuePolling(rec.serial);
    } else if (draftFighter.spriteSheetUrl) {
      spriteSourceBadge.textContent = `🔑 Serial ${rec.serial} Cargado`;
      sheetThumbImg.src = draftFighter.spriteSheetUrl;
      sheetThumbWrap.classList.remove('hidden');
      await preview2d?.updateFighter(draftFighter);
      myLockedFighter = JSON.parse(JSON.stringify(draftFighter));
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(myLockedFighter)); } catch {}
      populateLobby();
      showScreen('lobby');
    }
  } catch (err) {
    externalSheetStatus.textContent = `❌ ${err.message}`;
    externalSheetStatus.classList.remove('hidden');
  }
});

externalSheetInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  externalSheetStatus.classList.remove('hidden');
  externalSheetStatus.textContent = '✂️ Recortando fondo chroma y alineando las 6 poses...';

  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const processed = await processGeminiSpriteSheet(reader.result, true);
      draftFighter.spriteSource = 'gemini';
      draftFighter.spriteSheetDataUrl = processed.dataUrl;
      draftFighter.spriteSheetUrl = processed.url;
      draftFighter.masterSpriteDataUrl = null;
      if (processed.portrait) draftFighter.portrait = processed.portrait;

      spriteSourceBadge.textContent = '✨ Hoja Externa 6 Poses (Gemini)';
      sheetThumbImg.src = processed.dataUrl;
      sheetThumbWrap.classList.remove('hidden');
      await preview2d?.updateFighter(draftFighter);
      preview2d?.triggerPose('special');
      externalSheetStatus.textContent = '✅ ¡Hoja de 6 poses cargada y recortada! Probá los botones de pose y guardá tu personaje.';
    } catch (err) {
      externalSheetStatus.textContent = `❌ No se pudo procesar la hoja: ${err.message}`;
    }
  };
  reader.readAsDataURL(file);
  externalSheetInput.value = '';
});

// ================= OPTIONAL GEMINI 2-STEP AI PIPELINE =================
function refreshAiStatusUI(hasKey) {
  serverHasGeminiKey = hasKey;
  if (hasKey) {
    aiStatusPill.textContent = '🟢 Lista (.env)';
    aiStatusPill.classList.add('ready');
    aiKeyBox.classList.add('hidden');
  } else {
    aiStatusPill.textContent = '🔑 Opcional';
    aiStatusPill.classList.remove('ready');
    aiKeyBox.classList.remove('hidden');
  }
}

btnSaveKey.addEventListener('click', async () => {
  const key = geminiKeyInput.value.trim();
  if (key.length < 15) {
    aiProgress.textContent = '❌ Pegá una clave válida de Google AI Studio (empieza con AIza...).';
    aiProgress.classList.remove('hidden');
    return;
  }
  btnSaveKey.disabled = true;
  try {
    const resp = await fetch('/api/save-gemini-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: key })
    });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error || 'Error guardando la clave');
    geminiKeyInput.value = '';
    refreshAiStatusUI(true);
    aiProgress.textContent = '✅ Clave guardada en disco D (.env).';
    aiProgress.classList.remove('hidden');
  } catch (err) {
    aiProgress.textContent = `❌ ${err.message}`;
    aiProgress.classList.remove('hidden');
  } finally {
    btnSaveKey.disabled = false;
  }
});

function setAiBusy(busy) {
  btnGenMaster.disabled = busy;
  btnGenSheet.disabled = busy;
  btnGenerateAi.disabled = busy;
}

function checkReadyForAi() {
  if (!currentUploadedPhotoDataUrl) {
    aiProgress.textContent = '❌ Primero subí tu foto de cuerpo completo.';
    aiProgress.classList.remove('hidden');
    return null;
  }
  const inlineKey = geminiKeyInput.value.trim();
  if (!serverHasGeminiKey && inlineKey.length < 15) {
    aiKeyBox.classList.remove('hidden');
    aiProgress.textContent = '🔑 Pegá tu Gemini API Key arriba si querés redibujo IA personalizado.';
    aiProgress.classList.remove('hidden');
    return null;
  }
  return inlineKey || undefined;
}

async function runStep1Master(inlineKey) {
  aiProgress.classList.remove('hidden');
  aiProgress.textContent = '⏳ Paso 1/2: Creando Sprite Maestro SF2 con Gemini IA...';
  const resp = await fetch('/api/generate-master-sprite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: inlineKey,
      photoDataUrl: currentUploadedPhotoDataUrl,
      fighterName: draftFighter.name,
      physique: draftFighter.physique
    })
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) throw new Error(json.error || 'Error generando Sprite Maestro.');
  currentRawMasterDataUrl = json.dataUrl;
  const cleanMaster = await processMasterSprite(json.dataUrl);
  draftFighter.masterSpriteDataUrl = cleanMaster.dataUrl;
  draftFighter.spriteSheetDataUrl = null;
  draftFighter.spriteSource = 'gemini_master';
  if (cleanMaster.portrait) draftFighter.portrait = cleanMaster.portrait;
  spriteSourceBadge.textContent = '✨ Sprite Maestro Gemini IA';
  await preview2d?.updateFighter(draftFighter);
  return json.modelUsed;
}

async function runStep2Sheet(inlineKey) {
  aiProgress.classList.remove('hidden');
  aiProgress.textContent = '⏳ Paso 2/2: Generando las 6 poses con Gemini IA...';
  const resp = await fetch('/api/generate-combat-sheet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: inlineKey,
      photoDataUrl: currentUploadedPhotoDataUrl,
      masterDataUrl: currentRawMasterDataUrl || undefined,
      fighterName: draftFighter.name,
      physique: draftFighter.physique,
      powerDescription: draftFighter.power?.description,
      powerElement: draftFighter.power?.elementLabel
    })
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) throw new Error(json.error || 'Error generando las 6 poses.');
  const processed = await processGeminiSpriteSheet(json.dataUrl, true);
  draftFighter.spriteSource = 'gemini';
  draftFighter.spriteSheetDataUrl = processed.dataUrl;
  draftFighter.spriteSheetUrl = processed.url || json.rawSpriteUrl;
  if (processed.portrait) draftFighter.portrait = processed.portrait;
  spriteSourceBadge.textContent = '✨ Luchador Gemini IA (6 Poses)';
  sheetThumbImg.src = processed.dataUrl;
  sheetThumbWrap.classList.remove('hidden');
  await preview2d?.updateFighter(draftFighter);
  preview2d?.triggerPose('special');
  return json.modelUsed;
}

btnGenMaster.addEventListener('click', async () => {
  const key = checkReadyForAi();
  if (key === null) return;
  setAiBusy(true);
  try {
    const model = await runStep1Master(key);
    aiProgress.textContent = `✅ Sprite Maestro listo (${model}). Tocá "2️⃣ 6 Poses".`;
  } catch (err) {
    aiProgress.textContent = `❌ ${err.message}`;
  } finally {
    setAiBusy(false);
  }
});

btnGenSheet.addEventListener('click', async () => {
  const key = checkReadyForAi();
  if (key === null) return;
  setAiBusy(true);
  try {
    const model = await runStep2Sheet(key);
    aiProgress.textContent = `✅ 6 poses generadas (${model}) en disco D.`;
  } catch (err) {
    aiProgress.textContent = `❌ ${err.message}`;
  } finally {
    setAiBusy(false);
  }
});

btnGenerateAi.addEventListener('click', async () => {
  const key = checkReadyForAi();
  if (key === null) return;
  setAiBusy(true);
  try {
    await runStep1Master(key);
    const model = await runStep2Sheet(key);
    aiProgress.textContent = `✅ ¡Listo con ${model}! Guardado en disco D.`;
  } catch (err) {
    aiProgress.textContent = `❌ ${err.message}`;
  } finally {
    setAiBusy(false);
  }
});

function populateLobby() {
  const f = myLockedFighter;
  lobbyPortrait.src = f.portrait || createSamplePhotoDataUrl('street');
  lobbyName.textContent = f.name;
  lobbySerial.textContent = f.serial ? `🔑 Serial único: ${f.serial}` : '';
  const tag = f.spriteSource === 'gemini' ? '✨ Hoja 6 Poses IA' : '🕹️ SF2 Adaptado';
  const h = f.traits?.heightCm ? `${(f.traits.heightCm / 100).toFixed(2)}m` : '1.77m';
  const w = f.traits?.weightKg ? `${f.traits.weightKg}kg` : '76kg';
  lobbyDevice.textContent = `${tag} · ${f.device} · ${h} / ${w}`;
  lobbyPower.textContent = `⚡ ${f.power.name} (${f.power.elementLabel} · ${f.power.archetypeLabel})`;
  lobbyPower.style.color = f.power.color;
  lobbyPowerDesc.textContent = `"${f.power.description}"`;
}

btnLockFighter.addEventListener('click', async () => {
  draftFighter.name = fighterNameInput.value.trim().toUpperCase() || 'LUCHADOR';
  draftFighter.device = isMobile ? 'MÓVIL' : 'PC';

  // Ensure final adapted PNG is saved on Drive D so PC <-> Mobile multiplayer rooms sync cleanly!
  if (!draftFighter.spriteSheetUrl && draftFighter.spriteSheetDataUrl) {
    try {
      const resp = await fetch('/api/save-processed-sprite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: draftFighter.spriteSheetDataUrl })
      });
      const json = await resp.json();
      if (json.ok && json.url) draftFighter.spriteSheetUrl = json.url;
    } catch {}
  }

  // Register / update persistent User Serial on server so this fighter can be loaded from PC or Mobile!
  try {
    const regResp = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serial: draftFighter.serial || undefined,
        fighter: { ...draftFighter, spriteSheetDataUrl: null, masterSpriteDataUrl: null },
        photoDataUrl: currentUploadedPhotoDataUrl || undefined,
        enqueueForAgent: false
      })
    });
    const regJson = await regResp.json();
    if (regResp.ok && regJson.ok && regJson.serial) {
      updateSerialPill(regJson.serial);
    }
  } catch {}

  myLockedFighter = JSON.parse(JSON.stringify(draftFighter));
  const storable = { ...myLockedFighter, masterSpriteDataUrl: null };
  if (storable.spriteSheetUrl) storable.spriteSheetDataUrl = null;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(storable));
  } catch {}
  populateLobby();
  showScreen('lobby');
});

btnResetFighter.addEventListener('click', () => {
  leaveOnlineRoom();
  showScreen('creator');
});

// ================= WEBSOCKET MULTIPLAYER =================
function ensureSocket(onOpen) {
  if (ws && ws.readyState === WebSocket.OPEN) { onOpen(); return; }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${window.location.host}`);
  ws.addEventListener('open', () => { lobbyError.textContent = ''; onOpen(); });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'error') {
      lobbyError.textContent = msg.message;
      roomWaitingBox.classList.add('hidden');
      return;
    }
    if (msg.type === 'room_created') {
      activeRoomCode = msg.code;
      roomCodeDisplay.textContent = msg.code;
      roomLanUrl.textContent = `${lanBaseUrl}/?sala=${msg.code}`;
      roomWaitingBox.classList.remove('hidden');
      return;
    }
    if (msg.type === 'match_ready') {
      activeRoomCode = msg.code;
      roomWaitingBox.classList.add('hidden');
      mode = msg.role === 'p1' ? 'online_host' : 'online_guest';
      startMatch(msg.p1, msg.p2);
      return;
    }
    if (msg.type === 'pong_ts') {
      const rtt = Math.max(1, Math.round(performance.now() - msg.t));
      if (hudPingEl) {
        hudPingEl.textContent = `📶 ${rtt}ms`;
        hudPingEl.style.color = rtt < 110 ? '#86efac' : rtt < 220 ? '#fde047' : '#fb7185';
      }
      return;
    }
    if (msg.type === 'p2_input') {
      latestRemoteInput = unpackInputMask(msg.m ?? msg.input);
      return;
    }
    if (msg.type === 'state_sync') {
      latestGuestSnapshot = unpackSnapshot(msg.s || msg.state);
      const evs = msg.e || msg.state?.events;
      if (evs) for (const e of evs) handleCombatEvent(e);
      return;
    }
    if (msg.type === 'rematch') {
      if (mode === 'online_host' && engine) {
        engine.resetMatch();
        matchOverActions.classList.add('hidden');
      } else if (mode === 'online_guest') {
        matchOverActions.classList.add('hidden');
      }
      return;
    }
    if (msg.type === 'opponent_left') {
      stopMatch();
      lobbyError.textContent = msg.reason || 'Tu rival salió de la sala.';
      showScreen('lobby');
    }
  });
  ws.addEventListener('error', () => {
    lobbyError.textContent = 'No se pudo conectar al servidor multijugador.';
  });
}

function leaveOnlineRoom() {
  if (ws && ws.readyState === WebSocket.OPEN && activeRoomCode) {
    ws.send(JSON.stringify({ type: 'leave_room' }));
  }
  activeRoomCode = null;
  roomWaitingBox.classList.add('hidden');
}

function getNetworkFighterPayload() {
  const payload = { ...myLockedFighter };
  delete payload.spriteSheetDataUrl;
  delete payload.masterSpriteDataUrl;
  return payload;
}

btnCreateRoom.addEventListener('click', () => {
  lobbyError.textContent = '';
  ensureSocket(() => ws.send(JSON.stringify({ type: 'create_room', fighter: getNetworkFighterPayload() })));
});

btnCancelRoom.addEventListener('click', () => leaveOnlineRoom());

btnCopyLink.addEventListener('click', () => {
  navigator.clipboard?.writeText(roomLanUrl.textContent).then(() => {
    btnCopyLink.textContent = '✅ Link Copiado';
    setTimeout(() => { btnCopyLink.textContent = '📋 Copiar Link para Celular'; }, 1800);
  }).catch(() => {});
});

btnJoinRoom.addEventListener('click', () => {
  const code = joinCodeInput.value.trim().toUpperCase();
  if (code.length < 4) { lobbyError.textContent = 'Ingresá el código de 4 letras de la sala.'; return; }
  lobbyError.textContent = '';
  ensureSocket(() => ws.send(JSON.stringify({ type: 'join_room', code, fighter: getNetworkFighterPayload() })));
});

// ================= SOLO VS CPU =================
async function createCpuRival() {
  const processed = await processGeminiSpriteSheet(DEFAULT_RIVAL_SHEET, false);
  return {
    id: 'cpu_balrog_style',
    name: 'TITÁN (CPU)',
    device: 'ARCADE',
    physique: 'fuerte',
    traits: { heightScale: 1.05, widthScale: 1.06 },
    spriteSource: 'arcade',
    spriteSheetUrl: DEFAULT_RIVAL_SHEET,
    spriteSheetDataUrl: processed.dataUrl,
    portrait: processed.portrait || createSamplePhotoDataUrl('rival'),
    power: compilePower('Salto envuelto en fuego con una patada voladora brutal', 'PUÑO INFERNAL')
  };
}

btnPlayCpu.addEventListener('click', async () => {
  mode = 'cpu';
  const rival = await createCpuRival();
  startMatch(myLockedFighter, rival);
});

// ================= ARENA & COMBAT LOOP =================
let pendingSyncEvents = [];
let bannerTimeout = null;

function showBanner(text, sub = '', color = '#facc15', duration = 1200, showActions = false) {
  if (bannerTimeout) clearTimeout(bannerTimeout);
  bannerMain.textContent = text;
  bannerMain.style.color = color;
  bannerSub.textContent = sub || '';
  matchOverActions.classList.toggle('hidden', !showActions);
  centerBanner.classList.remove('hidden');
  if (duration > 0 && !showActions) {
    bannerTimeout = setTimeout(() => centerBanner.classList.add('hidden'), duration);
  }
}

function handleCombatEvent(ev) {
  if (mode === 'online_host') pendingSyncEvents.push(ev);

  if (ev.type === 'banner') {
    if (ev.sfx === 'round') sound.playRoundStart();
    showBanner(ev.text, ev.sub, ev.color, 950, false);
  } else if (ev.type === 'clear_banner') {
    centerBanner.classList.add('hidden');
  } else if (ev.type === 'sfx') {
    if (ev.sfx === 'whoosh') sound.playWhoosh();
    else if (ev.sfx === 'jump') sound.playJump();
  } else if (ev.type === 'special_callout') {
    sound.playSpecial(ev.element);
    arena2d?.triggerShake(0.28, 0xffffff);
    showBanner(`¡${ev.name}!`, '', ev.color, 900, false);
  } else if (ev.type === 'hit') {
    sound.playHit(ev.heavy);
    arena2d?.triggerShake(ev.heavy ? 0.36 : 0.16, ev.colorHex);
    arena2d?.spawnImpactBurst(ev.x, ev.y, ev.colorHex, ev.heavy ? 22 : 12, ev.heavy ? 1.25 : 0.85);
    if (ev.combo >= 2) {
      const el = document.getElementById(ev.attacker === 'p1' ? 'combo-p1' : 'combo-p2');
      el.textContent = `${ev.combo} HITS!`;
      el.classList.remove('hidden');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.add('hidden'), 1100);
    }
  } else if (ev.type === 'block_hit') {
    sound.playBlock();
    arena2d?.spawnImpactBurst(ev.x, ev.y, 0x38bdf8, 10, 0.75);
  } else if (ev.type === 'burst') {
    arena2d?.spawnImpactBurst(ev.x, ev.y, ev.colorHex, ev.count, ev.scale);
  } else if (ev.type === 'ground_spike') {
    arena2d?.spawnGroundSpike(ev.x, ev.colorHex, ev.height);
    arena2d?.triggerShake(0.18, ev.colorHex);
  } else if (ev.type === 'nova') {
    arena2d?.spawnNovaWave(ev.x, ev.y, ev.colorHex);
    arena2d?.triggerShake(0.4, ev.colorHex);
  } else if (ev.type === 'ko') {
    sound.playKO();
    arena2d?.triggerShake(0.55, 0xfacc15);
    showBanner(ev.text, ev.sub, '#f8fafc', 2400, false);
  } else if (ev.type === 'match_over') {
    showBanner(ev.text, `MARCADOR FINAL ${ev.sub}`, '#facc15', 0, true);
  }
}

function updateHud(snap, p1Prof, p2Prof) {
  document.getElementById('hud-timer').textContent = String(snap.timer).padStart(2, '0');
  document.getElementById('hud-round').textContent = `ROUND ${snap.round}`;

  document.getElementById('hud-p1-hp').style.width = `${Math.max(0, snap.p1.hp)}%`;
  document.getElementById('hud-p1-trail').style.width = `${Math.max(0, snap.p1.trailHp)}%`;
  document.getElementById('hud-p2-hp').style.width = `${Math.max(0, snap.p2.hp)}%`;
  document.getElementById('hud-p2-trail').style.width = `${Math.max(0, snap.p2.trailHp)}%`;

  document.getElementById('p1-r1').classList.toggle('won', snap.p1.roundsWon >= 1);
  document.getElementById('p1-r2').classList.toggle('won', snap.p1.roundsWon >= 2);
  document.getElementById('p2-r1').classList.toggle('won', snap.p2.roundsWon >= 1);
  document.getElementById('p2-r2').classList.toggle('won', snap.p2.roundsWon >= 2);

  const p1Segs = document.getElementById('hud-p1-drive').children;
  const p2Segs = document.getElementById('hud-p2-drive').children;
  for (let i = 0; i < 6; i++) {
    p1Segs[i].classList.toggle('active', snap.p1.drive >= i + 0.8);
    p2Segs[5 - i].classList.toggle('active', snap.p2.drive >= i + 0.8);
  }

  const p1Ready = snap.p1.power >= (p1Prof.power?.energyCost || 35);
  const p2Ready = snap.p2.power >= (p2Prof.power?.energyCost || 35);
  const p1Fill = document.getElementById('hud-p1-power-fill');
  const p2Fill = document.getElementById('hud-p2-power-fill');
  p1Fill.style.width = `${Math.min(100, snap.p1.power)}%`;
  p2Fill.style.width = `${Math.min(100, snap.p2.power)}%`;
  p1Fill.style.boxShadow = p1Ready ? `0 0 14px ${p1Prof.power.color}` : 'none';
  p2Fill.style.boxShadow = p2Ready ? `0 0 14px ${p2Prof.power.color}` : 'none';

  document.getElementById('hud-p1-power-label').textContent = `${p1Ready ? '⚡ LISTO: ' : ''}${p1Prof.power.name}`;
  document.getElementById('hud-p2-power-label').textContent = `${p2Ready ? '⚡ LISTO: ' : ''}${p2Prof.power.name}`;
}

let activeP1Profile = null;
let activeP2Profile = null;

// Compact bitmask & snapshot packing (~85% smaller WebSocket frames for lag-free mobile play!)
const ACTIONS_ENUM = ['idle', 'walk_fwd', 'walk_back', 'jump', 'block', 'punch', 'kick', 'special', 'hurt', 'ko', 'victory'];

function packInputMask(inp) {
  return (inp.left ? 1 : 0) | (inp.right ? 2 : 0) | (inp.jump ? 4 : 0) |
    (inp.block ? 8 : 0) | (inp.punch ? 16 : 0) | (inp.kick ? 32 : 0) | (inp.special ? 64 : 0);
}

function unpackInputMask(m) {
  if (m && typeof m === 'object') return m;
  const v = Number(m) || 0;
  return {
    left: Boolean(v & 1), right: Boolean(v & 2), jump: Boolean(v & 4),
    block: Boolean(v & 8), punch: Boolean(v & 16), kick: Boolean(v & 32), special: Boolean(v & 64)
  };
}

function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

function packFighter(f) {
  const ai = Math.max(0, ACTIONS_ENUM.indexOf(f.action));
  return [
    r2(f.x), r2(f.y), r2(f.vx), r2(f.vy), f.facing >= 0 ? 1 : -1,
    Math.round(f.hp), Math.round(f.trailHp), r2(f.drive), Math.round(f.power),
    ai, r2(f.actionProgress || 0), r2(f.hurtTimer || 0), r2(f.frozenTimer || 0), r2(f.burnTimer || 0),
    f.roundsWon || 0
  ];
}

function unpackFighter(a) {
  return {
    x: a[0], y: a[1], vx: a[2], vy: a[3], facing: a[4],
    hp: a[5], trailHp: a[6], drive: a[7], power: a[8],
    action: ACTIONS_ENUM[a[9]] || 'idle',
    actionProgress: a[10], hurtTimer: a[11], frozenTimer: a[12], burnTimer: a[13],
    roundsWon: a[14]
  };
}

function packSnapshot(s) {
  return [
    s.round, s.timer, s.phase === 'fight' ? 1 : s.phase === 'ko' ? 2 : s.phase === 'match_over' ? 3 : 0,
    s.koSlowMo ? 1 : 0,
    packFighter(s.p1),
    packFighter(s.p2),
    (s.projectiles || []).map((p) => [p.id, r2(p.x), r2(p.y), r2(p.vx), p.colorHex])
  ];
}

function unpackSnapshot(d) {
  if (!Array.isArray(d)) return d;
  const phases = ['intro', 'fight', 'ko', 'match_over'];
  return {
    round: d[0], timer: d[1], phase: phases[d[2]] || 'fight', koSlowMo: Boolean(d[3]),
    p1: unpackFighter(d[4]),
    p2: unpackFighter(d[5]),
    projectiles: (d[6] || []).map((p) => ({ id: p[0], x: p[1], y: p[2], vx: p[3], colorHex: p[4] }))
  };
}

// Smooth 60 FPS client interpolation + instant local P2 prediction on mobile guest!
function stepGuestRenderState(dt, targetSnap) {
  if (!targetSnap) return null;
  if (!guestRenderState) {
    guestRenderState = JSON.parse(JSON.stringify(targetSnap));
    return guestRenderState;
  }

  const g = guestRenderState;
  g.round = targetSnap.round;
  g.timer = targetSnap.timer;
  g.phase = targetSnap.phase;
  g.koSlowMo = targetSnap.koSlowMo;

  // Smooth velocity-assisted interpolation for remote P1
  const blendP1 = Math.min(1, dt * 16);
  g.p1.x += g.p1.vx * dt * 0.55;
  g.p1.x += (targetSnap.p1.x - g.p1.x) * blendP1;
  g.p1.y += (targetSnap.p1.y - g.p1.y) * Math.min(1, dt * 20);
  g.p1.vx = targetSnap.p1.vx;
  g.p1.vy = targetSnap.p1.vy;
  g.p1.facing = targetSnap.p1.facing;
  g.p1.hp = targetSnap.p1.hp;
  g.p1.trailHp += (targetSnap.p1.trailHp - g.p1.trailHp) * Math.min(1, dt * 10);
  g.p1.drive = targetSnap.p1.drive;
  g.p1.power = targetSnap.p1.power;
  g.p1.action = targetSnap.p1.action;
  g.p1.actionProgress = targetSnap.p1.actionProgress;
  g.p1.hurtTimer = Math.max(0, targetSnap.p1.hurtTimer);
  g.p1.frozenTimer = Math.max(0, targetSnap.p1.frozenTimer);
  g.p1.burnTimer = Math.max(0, targetSnap.p1.burnTimer);
  g.p1.roundsWon = targetSnap.p1.roundsWon;

  // Instant local prediction for Guest's OWN fighter (P2) + smooth authoritative reconciliation!
  if (g.phase === 'fight' && targetSnap.p2.hurtTimer <= 0 && targetSnap.p2.frozenTimer <= 0) {
    let dir = 0;
    if (localInput.left) dir -= 1;
    if (localInput.right) dir += 1;
    if (dir !== 0 && !['punch', 'kick', 'special', 'block'].includes(targetSnap.p2.action)) {
      g.p2.x = Math.max(-5.95, Math.min(5.95, g.p2.x + dir * 7.2 * dt));
      if (g.p2.y <= 0.02) g.p2.action = dir === targetSnap.p2.facing ? 'walk_fwd' : 'walk_back';
    } else {
      g.p2.action = targetSnap.p2.action;
    }
    if (localInput.punch && g.p2.action === 'idle') g.p2.action = 'punch';
    else if (localInput.kick && g.p2.action === 'idle') g.p2.action = 'kick';
    else if (localInput.block && g.p2.y <= 0.02) g.p2.action = 'block';
  } else {
    g.p2.action = targetSnap.p2.action;
  }

  // Smoothly reconcile predicted P2 position toward host truth (snaps faster if drift > 1.2)
  const drift = Math.abs(targetSnap.p2.x - g.p2.x);
  const reconcile = drift > 1.2 ? 0.45 : Math.min(1, dt * 11);
  g.p2.x += (targetSnap.p2.x - g.p2.x) * reconcile;
  g.p2.y += (targetSnap.p2.y - g.p2.y) * Math.min(1, dt * 20);
  g.p2.facing = targetSnap.p2.facing;
  g.p2.hp = targetSnap.p2.hp;
  g.p2.trailHp += (targetSnap.p2.trailHp - g.p2.trailHp) * Math.min(1, dt * 10);
  g.p2.drive = targetSnap.p2.drive;
  g.p2.power = targetSnap.p2.power;
  g.p2.actionProgress = targetSnap.p2.actionProgress;
  g.p2.hurtTimer = Math.max(0, targetSnap.p2.hurtTimer);
  g.p2.frozenTimer = Math.max(0, targetSnap.p2.frozenTimer);
  g.p2.burnTimer = Math.max(0, targetSnap.p2.burnTimer);
  g.p2.roundsWon = targetSnap.p2.roundsWon;

  // Extrapolate projectiles smoothly between snapshots
  g.projectiles = (targetSnap.projectiles || []).map((pr) => {
    const prev = (g.projectiles || []).find((op) => op.id === pr.id);
    if (prev) {
      return { ...pr, x: prev.x + pr.vx * dt + (pr.x - prev.x) * 0.35 };
    }
    return pr;
  });

  return g;
}

async function startMatch(p1Prof, p2Prof) {
  stopMatch();
  activeP1Profile = p1Prof;
  activeP2Profile = p2Prof;
  guestRenderState = null;

  showScreen('arena');
  touchLayer.classList.toggle('hidden', !isMobile);

  if (hudPingEl) {
    hudPingEl.classList.toggle('hidden', mode === 'cpu');
    if (mode !== 'cpu') {
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping_ts', t: performance.now() }));
        }
      }, 2000);
    }
  }

  if (!arena2d) {
    arena2d = new Arena2D(document.getElementById('arena-canvas'));
  }
  await arena2d.setFighters(p1Prof, p2Prof);

  document.getElementById('hud-p1-portrait').src = p1Prof.portrait || createSamplePhotoDataUrl('street');
  document.getElementById('hud-p2-portrait').src = p2Prof.portrait || createSamplePhotoDataUrl('rival');
  document.getElementById('hud-p1-name').textContent = `${p1Prof.name} · ${p1Prof.device}`;
  document.getElementById('hud-p2-name').textContent = `${p2Prof.name} · ${p2Prof.device}`;
  document.getElementById('hud-p1-power-fill').style.background = `linear-gradient(90deg, ${p1Prof.power.color}, ${p1Prof.power.secondaryColor})`;
  document.getElementById('hud-p2-power-fill').style.background = `linear-gradient(90deg, ${p2Prof.power.secondaryColor}, ${p2Prof.power.color})`;
  document.getElementById('hud-p1-power-label').style.color = p1Prof.power.color;
  document.getElementById('hud-p2-power-label').style.color = p2Prof.power.color;

  if (mode === 'cpu' || mode === 'online_host') {
    engine = new CombatEngine(p1Prof, p2Prof, { onEvent: handleCombatEvent });
  } else {
    engine = null;
    latestGuestSnapshot = {
      round: 1, timer: 99, phase: 'intro', koSlowMo: false,
      p1: { x: -2.5, y: 0, vx: 0, vy: 0, facing: 1, hp: 100, trailHp: 100, drive: 6, power: 55, action: 'idle', actionProgress: 0, hurtTimer: 0, frozenTimer: 0, burnTimer: 0, roundsWon: 0 },
      p2: { x: 2.5, y: 0, vx: 0, vy: 0, facing: -1, hp: 100, trailHp: 100, drive: 6, power: 55, action: 'idle', actionProgress: 0, hurtTimer: 0, frozenTimer: 0, burnTimer: 0, roundsWon: 0 },
      projectiles: []
    };
  }

  let prevTime = performance.now();
  const loop = (now) => {
    animFrameId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    let snap;
    if (combatPaused && mode === 'cpu') {
      snap = engine.getSnapshot();
    } else if (mode === 'cpu') {
      snap = engine.step(dt, localInput, null, true);
    } else if (mode === 'online_host') {
      snap = engine.step(dt, localInput, latestRemoteInput, false);
      const hasEvents = pendingSyncEvents.length > 0;
      // Send compact snapshots at steady ~24Hz (every 42ms) or immediately on combat events,
      // skipping frames if WebSocket send buffer backs up (prevents multi-second lag spikes!)
      if (ws && ws.readyState === WebSocket.OPEN && (hasEvents || (now - lastSyncSent >= 42 && ws.bufferedAmount < 4096))) {
        lastSyncSent = now;
        const msg = hasEvents
          ? { type: 'state_sync', s: packSnapshot(snap), e: pendingSyncEvents }
          : { type: 'state_sync', s: packSnapshot(snap) };
        ws.send(JSON.stringify(msg));
        pendingSyncEvents = [];
      }
    } else {
      // Guest only sends input on change (in sendImmediateGuestInput) + lightweight 160ms heartbeat
      if (ws && ws.readyState === WebSocket.OPEN && now - lastInputKeepalive >= 160 && ws.bufferedAmount < 2048) {
        lastInputKeepalive = now;
        ws.send(JSON.stringify({ type: 'p2_input', m: packInputMask(localInput) }));
      }
      snap = stepGuestRenderState(dt, latestGuestSnapshot);
    }

    if (snap) {
      arena2d.render(dt, snap);
      updateHud(snap, activeP1Profile, activeP2Profile);
    }
  };
  animFrameId = requestAnimationFrame(loop);
}

function stopMatch() {
  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  guestRenderState = null;
  centerBanner.classList.add('hidden');
  matchOverActions.classList.add('hidden');
}

btnToggleFilter.addEventListener('click', () => {
  if (!arena2d) return;
  arena2d.smoothFilter = !arena2d.smoothFilter;
  btnToggleFilter.textContent = arena2d.smoothFilter ? '✨ Filtro HD' : '👾 Pixel Puro';
});

btnToggleTouch.addEventListener('click', () => touchLayer.classList.toggle('hidden'));

btnMute.addEventListener('click', () => {
  sound.muted = !sound.muted;
  btnMute.textContent = sound.muted ? '🔇 Mudo' : '🔊 Sonido';
});

const exitToLobby = () => {
  stopMatch();
  leaveOnlineRoom();
  showScreen('lobby');
};
btnExitArena.addEventListener('click', exitToLobby);
btnBackLobby.addEventListener('click', exitToLobby);

btnRematch.addEventListener('click', () => {
  if (mode === 'cpu' && engine) {
    matchOverActions.classList.add('hidden');
    engine.resetMatch();
  } else if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'rematch' }));
    if (mode === 'online_host' && engine) {
      matchOverActions.classList.add('hidden');
      engine.resetMatch();
    }
  }
});

// ================= CUSTOMIZABLE INPUTS (CLICK-TO-REBIND + PRESETS + TOUCH) =================
const KEYBINDS_STORAGE_KEY = 'sf2_turbo_keybinds_v1';
const ACTION_META = [
  { key: 'left', label: '◀ Mover Izquierda' },
  { key: 'right', label: '▶ Mover Derecha' },
  { key: 'jump', label: '▲ Saltar' },
  { key: 'block', label: '🛡️ Bloquear / Guardia' },
  { key: 'punch', label: '👊 Puño Rápido' },
  { key: 'kick', label: '🦵 Patada Fuerte' },
  { key: 'special', label: '⚡ Poder Especial' }
];

const PRESET_WASD = {
  left: 'KeyA',
  right: 'KeyD',
  jump: 'KeyW',
  block: 'KeyS',
  punch: 'KeyJ',
  kick: 'KeyK',
  special: 'Space'
};

const PRESET_ARROWS = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  jump: 'ArrowUp',
  block: 'ArrowDown',
  punch: 'KeyZ',
  kick: 'KeyX',
  special: 'KeyC'
};

let keybinds = { ...PRESET_WASD };
let codeToAction = {};
let listeningAction = null;
let combatPaused = false;

function formatKeyCode(code) {
  if (!code) return '---';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  const map = {
    Space: 'ESPACIO',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ShiftLeft: 'SHIFT IZQ',
    ShiftRight: 'SHIFT DER',
    ControlLeft: 'CTRL IZQ',
    ControlRight: 'CTRL DER',
    Enter: 'ENTER',
    Tab: 'TAB',
    Backspace: 'BORRAR'
  };
  return map[code] || code;
}

function rebuildKeyLookup() {
  codeToAction = {};
  // Keep secondary arrow/classic fallbacks ONLY if user didn't bind those keys to something else
  const used = new Set(Object.values(keybinds));
  const defaultsAlt = [
    ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'jump'], ['ArrowDown', 'block'],
    ['KeyZ', 'punch'], ['KeyX', 'kick'], ['KeyC', 'special'], ['KeyL', 'special']
  ];
  for (const [altCode, act] of defaultsAlt) {
    if (!used.has(altCode)) codeToAction[altCode] = act;
  }
  for (const [act, code] of Object.entries(keybinds)) {
    if (code) codeToAction[code] = act;
  }
  if (controlsHintEl) {
    controlsHintEl.innerHTML =
      `PC: <strong>${formatKeyCode(keybinds.left)} / ${formatKeyCode(keybinds.right)}</strong> mover · ` +
      `<strong>${formatKeyCode(keybinds.jump)}</strong> saltar · ` +
      `<strong>${formatKeyCode(keybinds.block)}</strong> bloquear · ` +
      `<strong>${formatKeyCode(keybinds.punch)}</strong> puño · ` +
      `<strong>${formatKeyCode(keybinds.kick)}</strong> patada · ` +
      `<strong>${formatKeyCode(keybinds.special)}</strong> PODER`;
  }
}

function saveKeybinds() {
  try {
    localStorage.setItem(KEYBINDS_STORAGE_KEY, JSON.stringify(keybinds));
  } catch {}
  rebuildKeyLookup();
}

function loadKeybinds() {
  try {
    const raw = localStorage.getItem(KEYBINDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      keybinds = { ...PRESET_WASD, ...parsed };
    }
  } catch {}
  rebuildKeyLookup();
}

function renderKeybindModal() {
  keybindListEl.innerHTML = '';
  for (const item of ACTION_META) {
    const row = document.createElement('div');
    row.className = 'keybind-row';
    const isListening = listeningAction === item.key;
    row.innerHTML = `
      <span style="font-size: 13px; font-weight: 700;">${item.label}</span>
      <button type="button" class="keybind-btn ${isListening ? 'listening' : ''}" data-action="${item.key}">
        ${isListening ? '⌨️ Apretá una tecla...' : formatKeyCode(keybinds[item.key])}
      </button>
    `;
    keybindListEl.appendChild(row);
  }
  keybindListEl.querySelectorAll('.keybind-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      listeningAction = btn.dataset.action;
      renderKeybindModal();
    });
  });
}

function openControlsModal() {
  listeningAction = null;
  combatPaused = true;
  // Clear held keys so fighter doesn't keep walking while editing controls
  for (const k of Object.keys(localInput)) localInput[k] = false;
  renderKeybindModal();
  controlsModal.classList.remove('hidden');
}

function closeControlsModal() {
  listeningAction = null;
  combatPaused = false;
  controlsModal.classList.add('hidden');
}

btnLobbyControls.addEventListener('click', openControlsModal);
btnArenaControls.addEventListener('click', openControlsModal);
btnCloseControls.addEventListener('click', closeControlsModal);
btnDoneControls.addEventListener('click', closeControlsModal);
btnResetControls.addEventListener('click', () => {
  keybinds = { ...PRESET_WASD };
  listeningAction = null;
  saveKeybinds();
  renderKeybindModal();
});
btnPresetWasd.addEventListener('click', () => {
  keybinds = { ...PRESET_WASD };
  listeningAction = null;
  saveKeybinds();
  renderKeybindModal();
});
btnPresetArrows.addEventListener('click', () => {
  keybinds = { ...PRESET_ARROWS };
  listeningAction = null;
  saveKeybinds();
  renderKeybindModal();
});

function sendImmediateGuestInput() {
  if (mode === 'online_guest' && ws && ws.readyState === WebSocket.OPEN) {
    const mask = packInputMask(localInput);
    if (mask !== lastInputMask) {
      lastInputMask = mask;
      lastInputKeepalive = performance.now();
      ws.send(JSON.stringify({ type: 'p2_input', m: mask }));
    }
  }
}

window.addEventListener('keydown', (e) => {
  // Capture custom keybind when user clicked an action in the Controls Editor!
  if (!controlsModal.classList.contains('hidden')) {
    if (e.code === 'Escape') {
      e.preventDefault();
      if (listeningAction) {
        listeningAction = null;
        renderKeybindModal();
      } else {
        closeControlsModal();
      }
      return;
    }
    if (listeningAction) {
      e.preventDefault();
      // Remove duplicate binding from any other action
      for (const act of Object.keys(keybinds)) {
        if (keybinds[act] === e.code && act !== listeningAction) {
          keybinds[act] = '';
        }
      }
      keybinds[listeningAction] = e.code;
      listeningAction = null;
      saveKeybinds();
      renderKeybindModal();
    }
    return;
  }

  if (arenaScreen.classList.contains('hidden')) return;
  const action = codeToAction[e.code];
  if (action) {
    e.preventDefault();
    if (!localInput[action]) {
      localInput[action] = true;
      sendImmediateGuestInput();
    }
  }
});

window.addEventListener('keyup', (e) => {
  const action = codeToAction[e.code];
  if (action && localInput[action]) {
    localInput[action] = false;
    sendImmediateGuestInput();
  }
});

document.querySelectorAll('.tbtn[data-key]').forEach((btn) => {
  const key = btn.dataset.key;
  const down = (e) => {
    e.preventDefault();
    localInput[key] = true;
    btn.classList.add('pressed');
    sendImmediateGuestInput();
  };
  const up = (e) => {
    e.preventDefault();
    localInput[key] = false;
    btn.classList.remove('pressed');
    sendImmediateGuestInput();
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
});

loadKeybinds();

// ================= BOOTSTRAP =================
async function init() {
  try {
    const [netRes, aiRes] = await Promise.all([fetch('/api/network-info'), fetch('/api/ai-status')]);
    const info = await netRes.json();
    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocalHost && info.lan && info.lan.length > 0) {
      lanBaseUrl = info.lan[0].url;
    } else {
      lanBaseUrl = window.location.origin;
    }
    const aiInfo = await aiRes.json();
    refreshAiStatusUI(Boolean(aiInfo.hasKey));
  } catch {}

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('sala');
  if (urlRoom) joinCodeInput.value = urlRoom.toUpperCase().slice(0, 4);

  preview2d = new CharacterPreview2D(document.getElementById('preview-canvas'));
  refreshPowerPreview(false);

  // Start with sample photo automatically adapted into an authentic SF2 sprite!
  processPhotoDataUrl(createSamplePhotoDataUrl('street'), false);

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      myLockedFighter = JSON.parse(saved);
      if (myLockedFighter && myLockedFighter.name && myLockedFighter.power) {
        populateLobby();
        showScreen('lobby');
        return;
      }
    }
  } catch {}

  showScreen('creator');
}

init();
