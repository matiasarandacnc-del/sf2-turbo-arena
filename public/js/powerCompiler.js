// Balanced Spanish Special Power Compiler
// Converts any free-text description into a fair, fixed-budget fighting move with 3D VFX specs.

const ELEMENTS = [
  {
    id: 'lightning',
    label: 'Eléctrico',
    primary: '#38bdf8',
    secondary: '#e0f2fe',
    glow: 0x38bdf8,
    keywords: ['rayo', 'rayos', 'trueno', 'electric', 'eléctric', 'relampago', 'relámpago', 'volt', 'tormenta', 'chispa', 'plasma']
  },
  {
    id: 'fire',
    label: 'Fuego',
    primary: '#f97316',
    secondary: '#fef08a',
    glow: 0xf97316,
    keywords: ['fuego', 'llama', 'llamas', 'fenix', 'fénix', 'volcan', 'volcán', 'lava', 'infierno', 'quem', 'ard', 'dragon', 'dragón', 'explos', 'bomba']
  },
  {
    id: 'ice',
    label: 'Hielo',
    primary: '#22d3ee',
    secondary: '#ecfeff',
    glow: 0x22d3ee,
    keywords: ['hielo', 'glac', 'congel', 'nieve', 'frio', 'frío', 'escarcha', 'cristal', 'helad', 'ventisca']
  },
  {
    id: 'shadow',
    label: 'Sombra',
    primary: '#a855f7',
    secondary: '#f5d0fe',
    glow: 0xa855f7,
    keywords: ['sombra', 'oscur', 'noche', 'vacio', 'vacío', 'fantasma', 'espectro', 'ninja', 'demonio', 'abismo', 'negro', 'morado', 'violeta']
  },
  {
    id: 'poison',
    label: 'Tóxico',
    primary: '#22c55e',
    secondary: '#bbf7d0',
    glow: 0x22c55e,
    keywords: ['veneno', 'toxico', 'tóxico', 'acido', 'ácido', 'verde', 'planta', 'espora', 'bosque', 'radioactiv', 'slime']
  },
  {
    id: 'solar',
    label: 'Solar',
    primary: '#facc15',
    secondary: '#ffffff',
    glow: 0xfacc15,
    keywords: ['luz', 'sol', 'solar', 'dorado', 'oro', 'divin', 'angel', 'ángel', 'estrella', 'laser', 'láser', 'cosmos', 'energia', 'energía']
  },
  {
    id: 'wind',
    label: 'Viento',
    primary: '#2dd4bf',
    secondary: '#ccfbf1',
    glow: 0x2dd4bf,
    keywords: ['viento', 'tornado', 'ciclon', 'ciclón', 'huracan', 'huracán', 'aire', 'torbellino', 'tifon', 'tifón', 'velocidad']
  },
  {
    id: 'crimson',
    label: 'Impacto',
    primary: '#f43f5e',
    secondary: '#ffe4e6',
    glow: 0xf43f5e,
    keywords: ['sangre', 'rojo', 'carmes', 'furia', 'rabia', 'brutal', 'meteoro', 'puño', 'golpe', 'patada', 'terremoto', 'roca', 'piedra', 'tierra']
  }
];

const ARCHETYPES = [
  {
    id: 'teleport',
    label: 'Teletransporte',
    cost: 42,
    baseDamage: 18,
    baseRange: 95,
    baseSpeed: 96,
    keywords: ['teletransport', 'detras', 'detrás', 'espalda', 'desaparez', 'aparez', 'blink', 'flash', 'sombra', 'ninja', 'instant']
  },
  {
    id: 'ground_wave',
    label: 'Erupción de Suelo',
    cost: 40,
    baseDamage: 17,
    baseRange: 82,
    baseSpeed: 74,
    keywords: ['suelo', 'piso', 'tierra', 'terremoto', 'picos', 'estacas', 'erupci', 'ola', 'grieta', 'salen del', 'emergen', 'temblor']
  },
  {
    id: 'dash',
    label: 'Embestida Aérea',
    cost: 36,
    baseDamage: 20,
    baseRange: 72,
    baseSpeed: 92,
    keywords: ['patada', 'salto', 'volador', 'vuelo', 'embest', 'carga', 'corro', 'dash', 'puñetazo', 'uppercut', 'gancho', 'rodillazo', 'cabezazo', 'giro']
  },
  {
    id: 'nova',
    label: 'Explosión de Área',
    cost: 44,
    baseDamage: 21,
    baseRange: 56,
    baseSpeed: 84,
    keywords: ['explosion', 'explosión', 'area', 'área', 'alrededor', 'tornado', 'escudo', 'aura', 'onda expansiva', 'gravedad', 'rugido', 'grito', 'torbellino']
  },
  {
    id: 'projectile',
    label: 'Proyectil de Energía',
    cost: 35,
    baseDamage: 17,
    baseRange: 92,
    baseSpeed: 82,
    keywords: ['lanzo', 'disparo', 'rayo', 'bola', 'esfera', 'kame', 'hadouken', 'laser', 'láser', 'haz', 'proyectil', 'flecha', 'cuchilla', 'fuego', 'chorro', 'onda']
  }
];

const SECONDARY_EFFECTS = [
  {
    id: 'freeze',
    label: 'Congela / Aturde (1.0s)',
    shortLabel: 'ATURDE 1s',
    damageDelta: -3,
    keywords: ['congel', 'paraliz', 'aturd', 'stun', 'quieto', 'inmovil', 'inmóvil', 'electrocut', 'detiene', 'frena']
  },
  {
    id: 'knockback',
    label: 'Empuje Masivo',
    shortLabel: 'EMPUJE ALTO',
    damageDelta: -1,
    keywords: ['empuj', 'mand', 'volar', 'lejos', 'lanza', 'retroced', 'revienta', 'choca', 'pared', 'tornado']
  },
  {
    id: 'burn',
    label: 'Daño Progresivo (+6)',
    shortLabel: 'QUEMADURA',
    damageDelta: -2,
    keywords: ['quem', 'veneno', 'acido', 'ácido', 'toxico', 'tóxico', 'sangr', 'fuego', 'lava', 'arde', 'derrite']
  },
  {
    id: 'lifesteal',
    label: 'Robo de Vida (+8 HP)',
    shortLabel: 'ROBO VIDA',
    damageDelta: -3,
    keywords: ['cura', 'sanar', 'roba', 'vida', 'absorbe', 'vampiro', 'drena', 'recupera']
  },
  {
    id: 'guard_break',
    label: 'Rompe Guardia',
    shortLabel: 'ROMPE GUARDIA',
    damageDelta: 0,
    keywords: ['rompe', 'atraviesa', 'escudo', 'guardia', 'bloqueo', 'brutal', 'pesad', 'destroz', 'martillo']
  }
];

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function generatePowerName(desc, element, archetype) {
  const clean = String(desc || '').trim();
  const norm = normalize(clean);

  // Extract memorable noun/adjective combos if present
  const prefixes = {
    projectile: ['RAYO', 'ONDA', 'CAÑÓN', 'ESFERA'],
    dash: ['PATADA', 'EMBESTIDA', 'GOLPE', 'COMETA'],
    ground_wave: ['ERUPCIÓN', 'OLA', 'FISURA', 'IMPACTO'],
    teleport: ['DESTELLO', 'SOMBRA', 'CORTE', 'ASALTO'],
    nova: ['EXPLOSIÓN', 'TORMENTA', 'NOVA', 'VÓRTICE']
  };
  const suffixes = {
    lightning: ['TORMENTA', 'VOLTAICO', 'ELÉCTRICO', 'RELÁMPAGO'],
    fire: ['FÉNIX', 'VOLCÁNICO', 'INFERNAL', 'SOLAR'],
    ice: ['GLACIAL', 'ÁRTICO', 'CRISTAL', 'CERO'],
    shadow: ['UMBRÍO', 'ESPECTRAL', 'NOCTURNO', 'FANTASMA'],
    poison: ['TÓXICO', 'VENENOSO', 'ÁCIDO', 'ESPORA'],
    solar: ['ESTELAR', 'RADIANTE', 'DORADO', 'CÓSMICO'],
    wind: ['CICLÓN', 'HURACÁN', 'SÓNICO', 'TEMPESTAD'],
    crimson: ['BRUTAL', 'FURIA', 'TITÁN', 'SÍSMICO']
  };

  if (norm.includes('patada') && element.id === 'fire') return 'PATADA FÉNIX';
  if (norm.includes('rayo') && element.id === 'lightning') return 'RAYO TORMENTA';
  if (norm.includes('hielo') && archetype.id === 'ground_wave') return 'ONDA GLACIAL';
  if (norm.includes('teletransport') && element.id === 'shadow') return 'ASALTO SOMBRA';
  if (norm.includes('tornado')) return `TORNADO ${suffixes[element.id][0]}`;
  if (norm.includes('kame')) return `ONDA ${suffixes[element.id][0]}`;

  const h = hashString(norm || 'poder');
  const pList = prefixes[archetype.id] || prefixes.projectile;
  const sList = suffixes[element.id] || suffixes.lightning;
  return `${pList[h % pList.length]} ${sList[(h >> 3) % sList.length]}`;
}

export function compilePower(description, customName = '') {
  const rawDesc = String(description || '').trim() || 'Lanzo un rayo eléctrico azul que empuja al rival';
  const norm = normalize(rawDesc);

  // Detect element
  let element = ELEMENTS[0];
  let bestElScore = 0;
  for (const el of ELEMENTS) {
    let score = 0;
    for (const kw of el.keywords) {
      if (norm.includes(normalize(kw))) score += kw.length;
    }
    if (score > bestElScore) {
      bestElScore = score;
      element = el;
    }
  }
  if (bestElScore === 0) {
    element = ELEMENTS[hashString(norm) % ELEMENTS.length];
  }

  // Detect archetype
  let archetype = ARCHETYPES[4]; // default projectile
  let bestArchScore = 0;
  for (const arch of ARCHETYPES) {
    let score = 0;
    for (const kw of arch.keywords) {
      if (norm.includes(normalize(kw))) score += kw.length;
    }
    if (score > bestArchScore) {
      bestArchScore = score;
      archetype = arch;
    }
  }

  // Detect secondary effect
  let effect = SECONDARY_EFFECTS[1]; // default knockback
  let bestEffScore = 0;
  for (const eff of SECONDARY_EFFECTS) {
    let score = 0;
    for (const kw of eff.keywords) {
      if (norm.includes(normalize(kw))) score += kw.length;
    }
    if (score > bestEffScore) {
      bestEffScore = score;
      effect = eff;
    }
  }
  if (bestEffScore === 0) {
    if (element.id === 'ice' || element.id === 'lightning') effect = SECONDARY_EFFECTS[0];
    else if (element.id === 'fire' || element.id === 'poison') effect = SECONDARY_EFFECTS[2];
    else effect = SECONDARY_EFFECTS[1];
  }

  // Strict fairness guard: cap damage to [14..22] even if user writes "infinito / mato de un golpe"
  const heavyWords = ['gigante', 'enorme', 'brutal', 'fuerte', 'mega', 'super', 'ultra', 'nuclear', 'infinit', 'mato'];
  const fastWords = ['rapido', 'rápido', 'veloz', 'instant', 'combo', 'rafaga', 'ráfaga'];
  const wantsHeavy = heavyWords.some((w) => norm.includes(normalize(w)));
  const wantsFast = fastWords.some((w) => norm.includes(normalize(w)));

  let damage = archetype.baseDamage + effect.damageDelta;
  let speed = archetype.baseSpeed;
  let cost = archetype.cost;

  if (wantsHeavy && !wantsFast) {
    damage = Math.min(22, damage + 3);
    speed = Math.max(60, speed - 12);
    cost = Math.min(55, cost + 8);
  } else if (wantsFast && !wantsHeavy) {
    damage = Math.max(13, damage - 2);
    speed = Math.min(98, speed + 10);
    cost = Math.max(30, cost - 5);
  }

  const finalName = String(customName || '').trim().toUpperCase().slice(0, 22)
    || generatePowerName(rawDesc, element, archetype);

  return {
    name: finalName,
    description: rawDesc.slice(0, 180),
    archetype: archetype.id,
    archetypeLabel: archetype.label,
    element: element.id,
    elementLabel: element.label,
    color: element.primary,
    secondaryColor: element.secondary,
    glowHex: element.glow,
    effect: effect.id,
    effectLabel: effect.label,
    effectShort: effect.shortLabel,
    damage: Math.round(damage),
    range: archetype.baseRange,
    speed: Math.round(speed),
    energyCost: Math.round(cost),
    knockback: effect.id === 'knockback' ? 2.8 : 1.55
  };
}
