import type { App } from "obsidian";
import type { DemoSpec, HubSettings } from "../data/types";
import { ensureFolderExists } from "./frontmatterWriter";

export function getDemoSpec(settings: HubSettings): DemoSpec {
  const cRoot = settings.campaignsFolder;
  const sRoot = settings.supplementsFolder;
  return {
    rootFolders: [
      `${cRoot}/_Demo - Cinzas de Valoria`,
      `${cRoot}/_Demo - O Bastiao Submerso`,
      `${sRoot}/Demo Bestiario`,
      "assets/_demo",
    ],
    sidecarFiles: [`${settings.sheetDataFolder}/demo-seraphina-01.json`],
    assetFolder: "assets/_demo",
    campaigns: [
      {
        slug: "demo-cinzas-de-valoria",
        title: "Cinzas de Valoria",
        role: "player",
        folder: `${cRoot}/_Demo - Cinzas de Valoria`,
      },
      {
        slug: "demo-o-bastiao-submerso",
        title: "O Bastião Submerso",
        role: "gm",
        folder: `${cRoot}/_Demo - O Bastiao Submerso`,
      },
    ],
  };
}

function makeEditorialSvg(options: {
  title: string;
  subtitle: string;
  bg1: string;
  bg2: string;
  gold: string;
  emblem: "sun" | "wave" | "shield" | "crown" | "lantern" | "compass";
}): string {
  const { title, subtitle, bg1, bg2, gold, emblem } = options;
  const emblemPath =
    emblem === "sun"
      ? `<circle cx="300" cy="360" r="62" fill="none" stroke="${gold}" stroke-width="3"/>
         <circle cx="300" cy="360" r="36" fill="${gold}" opacity="0.22"/>
         <path d="M300 264 L300 288 M300 432 L300 456 M204 360 L228 360 M372 360 L396 360 M232 292 L250 310 M350 410 L368 428 M368 292 L350 310 M250 410 L232 428" stroke="${gold}" stroke-width="3" stroke-linecap="round"/>`
      : emblem === "wave"
      ? `<path d="M210 385 Q255 340 300 385 T390 385" fill="none" stroke="${gold}" stroke-width="4" stroke-linecap="round"/>
         <path d="M225 415 Q262 378 300 415 T375 415" fill="none" stroke="${gold}" stroke-width="2.5" opacity="0.7" stroke-linecap="round"/>
         <polygon points="300,275 345,355 255,355" fill="none" stroke="${gold}" stroke-width="3"/>
         <circle cx="300" cy="330" r="12" fill="${gold}" opacity="0.35"/>`
      : emblem === "shield"
      ? `<path d="M300 270 L372 302 L360 398 Q336 442 300 462 Q264 442 240 398 L228 302 Z" fill="${gold}" opacity="0.14" stroke="${gold}" stroke-width="3"/>
         <path d="M300 296 L300 432 M254 348 L346 348" stroke="${gold}" stroke-width="2.5" opacity="0.85"/>`
      : emblem === "crown"
      ? `<path d="M225 408 L242 325 L278 365 L300 305 L322 365 L358 325 L375 408 Z" fill="${gold}" opacity="0.18" stroke="${gold}" stroke-width="3" stroke-linejoin="round"/>
         <line x1="220" y1="428" x2="380" y2="428" stroke="${gold}" stroke-width="3"/>`
      : emblem === "lantern"
      ? `<rect x="266" y="316" width="68" height="104" rx="14" fill="${gold}" opacity="0.16" stroke="${gold}" stroke-width="3"/>
         <path d="M276 316 L300 284 L324 316 M258 420 L342 420" stroke="${gold}" stroke-width="3" fill="none"/>
         <circle cx="300" cy="368" r="16" fill="${gold}" opacity="0.55"/>`
      : `<circle cx="300" cy="360" r="74" fill="none" stroke="${gold}" stroke-width="2.5"/>
         <polygon points="300,275 316,348 385,360 316,372 300,445 284,372 215,360 284,348" fill="${gold}" opacity="0.22" stroke="${gold}" stroke-width="2"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="40%" r="45%">
      <stop offset="0%" stop-color="${gold}" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="${gold}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="900" fill="url(#bg)"/>
  <rect width="600" height="900" fill="url(#glow)"/>
  <rect x="26" y="26" width="548" height="848" rx="10" fill="none" stroke="${gold}" stroke-width="2" opacity="0.65"/>
  <rect x="40" y="40" width="520" height="820" rx="6" fill="none" stroke="${gold}" stroke-width="1" opacity="0.35"/>
  <path d="M40 90 L90 40 M510 40 L560 90 M40 810 L90 860 M510 860 L560 810" stroke="${gold}" stroke-width="1.5" opacity="0.55"/>
  ${emblemPath}
  <line x1="120" y1="560" x2="480" y2="560" stroke="${gold}" stroke-width="1.5" opacity="0.55"/>
  <text x="300" y="645" text-anchor="middle" fill="#F6F0E6" font-family="Georgia, Cambria, serif" font-size="40" font-weight="700" letter-spacing="1.5">${title}</text>
  <text x="300" y="695" text-anchor="middle" fill="${gold}" font-family="Georgia, Cambria, serif" font-size="18" letter-spacing="3">${subtitle.toUpperCase()}</text>
  <text x="300" y="820" text-anchor="middle" fill="${gold}" opacity="0.7" font-family="Georgia, Cambria, serif" font-size="13" letter-spacing="4">RPG VAULT HUB · DEMO</text>
</svg>`;
}

async function writeFileForce(
  app: App,
  filePath: string,
  content: string
): Promise<void> {
  const folder = filePath.includes("/")
    ? filePath.slice(0, filePath.lastIndexOf("/"))
    : "";
  if (folder) {
    await ensureFolderExists(app, folder);
  }
  await app.vault.adapter.write(filePath, content);
}

export async function hasDemoCampaigns(
  app: App,
  settings: HubSettings
): Promise<boolean> {
  const spec = getDemoSpec(settings);
  for (const folder of spec.rootFolders) {
    if (await app.vault.adapter.exists(folder)) {
      return true;
    }
  }
  return false;
}

export async function generateDemoCampaigns(
  app: App,
  settings: HubSettings
): Promise<number> {
  const spec = getDemoSpec(settings);
  const c1 = `${settings.campaignsFolder}/_Demo - Cinzas de Valoria`;
  const c2 = `${settings.campaignsFolder}/_Demo - O Bastiao Submerso`;
  const bestiary = `${settings.supplementsFolder}/Demo Bestiario`;
  const assets = spec.assetFolder;

  const files: Record<string, string> = {
    // Lightweight Editorial SVG Artworks
    [`${assets}/cover-valoria.svg`]: makeEditorialSvg({
      title: "Cinzas de Valoria",
      subtitle: "Crônica do Sol Velado",
      bg1: "#3b1d12",
      bg2: "#19100c",
      gold: "#d99b4e",
      emblem: "sun",
    }),
    [`${assets}/cover-bastiao.svg`]: makeEditorialSvg({
      title: "O Bastião Submerso",
      subtitle: "Dossiê do Mestre",
      bg1: "#143538",
      bg2: "#0c191c",
      gold: "#7ac4be",
      emblem: "wave",
    }),
    [`${assets}/portrait-seraphina.svg`]: makeEditorialSvg({
      title: "Seraphina",
      subtitle: "Paladina do Sol Velado",
      bg1: "#4d2614",
      bg2: "#1f120d",
      gold: "#e5b869",
      emblem: "shield",
    }),
    [`${assets}/portrait-kaelen.svg`]: makeEditorialSvg({
      title: "Lorde Kaelen",
      subtitle: "Regente de Valoria",
      bg1: "#3a1b24",
      bg2: "#170d11",
      gold: "#d8a863",
      emblem: "crown",
    }),
    [`${assets}/loc-valoria.svg`]: makeEditorialSvg({
      title: "Valoria",
      subtitle: "Cidadela das Cinzas",
      bg1: "#422a1b",
      bg2: "#1c140f",
      gold: "#c99a5b",
      emblem: "compass",
    }),
    [`${assets}/item-lanterna.svg`]: makeEditorialSvg({
      title: "Lanterna de Solis",
      subtitle: "Relíquia Ancestral",
      bg1: "#4f3211",
      bg2: "#1b1208",
      gold: "#f0c869",
      emblem: "lantern",
    }),

    // =====================================================================
    // CAMPAIGN 1 — PLAYER ROLE: Cinzas de Valoria (D&D 5e)
    // =====================================================================
    [`${c1}/_campanha.md`]: `---
type: campaign
title: "Cinzas de Valoria"
system: "D&D 5e"
role: player
status: active
setting: "Reino de Valoria"
cover: "${assets}/cover-valoria.svg"
accent: "#8e4501"
started: "2026-01-12"
tags:
  - demo
  - fantasia-sombria
---

# Cinzas de Valoria

Há sete invernos, o eclipse de cinzas extinguiu o Farol de [[Valoria]]. Como aventureiros reunidos sob juramentos quebrados, investigamos os desaparecimentos em [[Porto Cinza]] e os segredos da [[Ordem do Sol Velado]].
`,

    // Sessions (3 layers each + rich wikilinks)
    [`${c1}/Sessoes/Sessão 01.md`]: `---
type: session
campaign: "Cinzas de Valoria"
number: 1
title: "O Sino de Cinzas"
date: "2026-01-12"
cover: "${assets}/loc-valoria.svg"
locations:
  - "[[Valoria]]"
  - "[[Taverna da Brasa Antiga]]"
playlist: "https://open.spotify.com/"
tags:
  - demo
  - ato-1
---

# Sessão 01 — O Sino de Cinzas

## Anotações de Sessão

- Chegamos sob chuva fina à [[Taverna da Brasa Antiga]], no coração de [[Valoria]].
- [[Mestra Isolde]] revelou que a [[Lanterna de Solis]] foi vista pela última vez antes do bloqueio em [[Porto Cinza]].
- [[Seraphina]] reconheceu o selo da [[Ordem do Sol Velado]] no anel do mensageiro ferido.
- [[Dorian Vance]] negociou passagem segura com [[Tarik, o Barqueiro]] enquanto [[Lyra Vento-Frio]] descobriu espiões da [[Casa Corvus]].

## Resumo da Sessão

O grupo se reuniu na [[Taverna da Brasa Antiga]] em [[Valoria]] após o toque inesperado do Sino de Cinzas. [[Mestra Isolde]] contratou [[Seraphina]], [[Dorian Vance]] e [[Lyra Vento-Frio]] para rastrear a desaparecida [[Lanterna de Solis]] antes que os agentes da [[Casa Corvus]] cheguem ao relicário.

## Sessão Completa

Quando o crepúsculo tingiu de cobre as muralhas de [[Valoria]], o antigo sino da praça dobrou sozinho pela primeira vez em sete anos. No salão enfumaçado da [[Taverna da Brasa Antiga]], [[Seraphina]] ergueu os olhos do diário de juramentos no exato momento em que um mensageiro cambaleou pela porta.

[[Mestra Isolde]] agiu rápido, trancando as venezianas enquanto [[Lyra Vento-Frio]] examinava o pergaminho selado pela [[Ordem do Sol Velado]]. A mensagem mencionava [[Lorde Kaelen Corvus]] e uma entrega clandestina no cais de [[Porto Cinza]]. Antes da madrugada, [[Dorian Vance]] garantiu um bote junto a [[Tarik, o Barqueiro]] e o grupo partiu rio abaixo levando o [[Selo de Cinzas]].
`,

    [`${c1}/Sessoes/Sessão 02.md`]: `---
type: session
campaign: "Cinzas de Valoria"
number: 2
title: "Névoa sobre o Cais"
date: "2026-01-19"
locations:
  - "[[Porto Cinza]]"
  - "[[Farol Quebrado]]"
tags:
  - demo
  - investigacao
---

# Sessão 02 — Névoa sobre o Cais

## Anotações de Sessão

- Desembarque tenso em [[Porto Cinza]] sob vigília dos mercenários da [[Casa Corvus]].
- Encontramos o corpo de [[Irmão Aldric]] próximo às escadarias do [[Farol Quebrado]].
- [[Vespera, a Cartógrafa]] nos entregou o mapa das catacumbas em troca da promessa de proteção.
- Recuperamos a [[Adaga da Maré]] no armazém inundado.

## Resumo da Sessão

Em [[Porto Cinza]], o grupo descobriu o assassinato de [[Irmão Aldric]] nas redondezas do [[Farol Quebrado]]. Com auxílio de [[Vespera, a Cartógrafa]], desvendaram a rota secreta usada pela [[Casa Corvus]] para contrabandear relíquias ligadas a [[Solis, o Vigia]].

## Sessão Completa

A neblina salgada de [[Porto Cinza]] engolia o som dos remos quando [[Tarik, o Barqueiro]] encostou o barco nos pilares apodrecidos. Seguindo a trilha deixada pelo [[Selo de Cinzas]], [[Seraphina]] e [[Dorian Vance]] escalaram a encosta do [[Farol Quebrado]], onde encontraram [[Irmão Aldric]] caído junto a um brasão carbonizado da [[Ordem do Sol Velado]].

Escondida no sótão da oficina portuária, [[Vespera, a Cartógrafa]] confirmou que [[Lorde Kaelen Corvus]] havia levado a [[Lanterna de Solis]] de volta para a cidadela alta de [[Valoria]].
`,

    [`${c1}/Sessoes/Sessão 03.md`]: `---
type: session
campaign: "Cinzas de Valoria"
number: 3
title: "Audiência nas Cinzas"
date: "2026-01-26"
cover: "${assets}/portrait-kaelen.svg"
locations:
  - "[[Valoria]]"
  - "[[Taverna da Brasa Antiga]]"
tags:
  - demo
  - intriga
---

# Sessão 03 — Audiência nas Cinzas

## Anotações de Sessão

- Retorno secreto a [[Valoria]] com apoio de [[Mestra Isolde]].
- Confronto diplomático com [[Lorde Kaelen Corvus]] no baile da corte.
- [[Seraphina]] ouviu o sussurro de [[Solis, o Vigia]] quando se aproximou da [[Lanterna de Solis]].
- Gancho: a lanterna desperta apenas nas mãos de um portador da [[Ordem do Sol Velado]].

## Resumo da Sessão

O grupo infiltrou-se na recepção de inverno em [[Valoria]] e confrontou [[Lorde Kaelen Corvus]] diante dos nobres. Embora o regente tenha mantido a posse da [[Lanterna de Solis]], [[Seraphina]] recebeu uma visão de [[Solis, o Vigia]] apontando para uma câmara selada sob a cidade.

## Sessão Completa

Sob candelabros de latão, [[Lorde Kaelen Corvus]] recebeu os convidados como se nenhuma sombra pairasse sobre [[Valoria]]. [[Lyra Vento-Frio]] distraiu a guarda enquanto [[Dorian Vance]] copiava os registros fiscais da [[Casa Corvus]]. No momento em que [[Seraphina]] cruzou o salão principal, a [[Lanterna de Solis]] brilhou em âmbar intenso, ecoando a voz serena de [[Solis, o Vigia]].
`,

    // NPCs (6 varied statuses across 2 cities)
    [`${c1}/NPCs/Mestra Isolde.md`]: `---
type: npc
campaign: "Cinzas de Valoria"
status: alive
role: "Arquivista da Ordem"
location: "[[Valoria]]"
factions:
  - "[[Ordem do Sol Velado]]"
cover: "${assets}/cover-valoria.svg"
tags:
  - demo
  - aliada
---

# Mestra Isolde

Veterana estudiosa das crônicas pré-eclipse e principal contato do grupo na [[Taverna da Brasa Antiga]]. Mantém arquivos codificados da [[Ordem do Sol Velado]].
`,

    [`${c1}/NPCs/Lorde Kaelen Corvus.md`]: `---
type: npc
campaign: "Cinzas de Valoria"
status: alive
role: "Regente & Patriarca"
location: "[[Valoria]]"
factions:
  - "[[Casa Corvus]]"
cover: "${assets}/portrait-kaelen.svg"
gallery:
  - "${assets}/portrait-kaelen.svg"
  - "${assets}/loc-valoria.svg"
tags:
  - demo
  - antagonista
---

# Lorde Kaelen Corvus

Nobre calculista que consolidou o controle comercial sobre [[Valoria]] após o eclipse. Afirma guardar a [[Lanterna de Solis]] para proteger a cidade, mas seus agentes silenciam testemunhas em [[Porto Cinza]].
`,

    [`${c1}/NPCs/Irmão Aldric.md`]: `---
type: npc
campaign: "Cinzas de Valoria"
status: dead
role: "Guardião do Relicário"
location: "[[Porto Cinza]]"
factions:
  - "[[Ordem do Sol Velado]]"
tags:
  - demo
---

# Irmão Aldric

Monge veterano responsável por escoltar relíquias solares entre [[Valoria]] e [[Porto Cinza]]. Foi encontrado sem vida nas escadarias do [[Farol Quebrado]].
`,

    [`${c1}/NPCs/Vespera, a Cartógrafa.md`]: `---
type: npc
campaign: "Cinzas de Valoria"
status: alive
role: "Cartógrafa Clandestina"
location: "[[Porto Cinza]]"
factions:
  - "[[Ordem do Sol Velado]]"
tags:
  - demo
  - informante
---

# Vespera, a Cartógrafa

Mapeia rotas de contrabando, marés e túneis antigos em [[Porto Cinza]]. Conhece cada pedra do [[Farol Quebrado]].
`,

    [`${c1}/NPCs/Tarik, o Barqueiro.md`]: `---
type: npc
campaign: "Cinzas de Valoria"
status: unknown
role: "Contrabandista Fluvial"
location: "[[Porto Cinza]]"
factions:
  - "[[Casa Corvus]]"
tags:
  - demo
---

# Tarik, o Barqueiro

Conduz balsas silenciosas entre [[Valoria]] e [[Porto Cinza]]. Depois do incidente no cais, ninguém soube dizer se fugiu ou se foi capturado pela [[Casa Corvus]].
`,

    [`${c1}/NPCs/Solis, o Vigia.md`]: `---
type: npc
campaign: "Cinzas de Valoria"
status: deity
role: "Divindade Solar Esquecida"
location: "[[Valoria]]"
factions:
  - "[[Ordem do Sol Velado]]"
cover: "${assets}/item-lanterna.svg"
tags:
  - demo
  - divindade
---

# Solis, o Vigia

Entidade luminosa venerada antes do eclipse de cinzas. Suas poucas manifestações recentes ocorrem através da [[Lanterna de Solis]].
`,

    // Locations (2 cities + 2 child locations)
    [`${c1}/Locais/Valoria.md`]: `---
type: location
campaign: "Cinzas de Valoria"
location_type: city
cover: "${assets}/loc-valoria.svg"
tags:
  - demo
  - capital
---

# Valoria

Cidadela erguida em terraços de basalto acima do Rio Cinzento. Governada com mão firme por [[Lorde Kaelen Corvus]].
`,

    [`${c1}/Locais/Taverna da Brasa Antiga.md`]: `---
type: location
campaign: "Cinzas de Valoria"
location_type: building
parent: "[[Valoria]]"
tags:
  - demo
  - taverna
---

# Taverna da Brasa Antiga

Estalagem aconchegante de madeira enegrecida cuja lareira nunca se apagou desde a fundação de [[Valoria]]. Ponto de encontro seguro de [[Mestra Isolde]].
`,

    [`${c1}/Locais/Porto Cinza.md`]: `---
type: location
campaign: "Cinzas de Valoria"
location_type: city
cover: "${assets}/cover-bastiao.svg"
tags:
  - demo
  - porto
---

# Porto Cinza

Cidade portuária coberta por neblina salgada constante, marcada por docas rangentes e rivalidade surda entre pescadores e agentes da [[Casa Corvus]].
`,

    [`${c1}/Locais/Farol Quebrado.md`]: `---
type: location
campaign: "Cinzas de Valoria"
location_type: landmark
parent: "[[Porto Cinza]]"
tags:
  - demo
  - ruina
---

# Farol Quebrado

Torre costeira partida ao meio durante o eclipse. Local da emboscada contra [[Irmão Aldric]].
`,

    // Lore & Factions
    [`${c1}/Lore/Ordem do Sol Velado.md`]: `---
type: lore
campaign: "Cinzas de Valoria"
category: "Facção Religiosa"
cover: "${assets}/cover-valoria.svg"
related:
  - "[[Solis, o Vigia]]"
  - "[[Valoria]]"
tags:
  - demo
  - faccao
---

# Ordem do Sol Velado

Irmandade discreta dedicada a preservar a memória de [[Solis, o Vigia]] e reacender o grande farol de [[Valoria]].
`,

    [`${c1}/Lore/Casa Corvus.md`]: `---
type: lore
campaign: "Cinzas de Valoria"
category: "Casa Nobre"
cover: "${assets}/portrait-kaelen.svg"
related:
  - "[[Valoria]]"
  - "[[Porto Cinza]]"
tags:
  - demo
  - faccao
---

# Casa Corvus

Dinastia mercantil que monopoliza o sal, o óleo de lamparina e as licenças portuárias desde o eclipse.
`,

    // Items
    [`${c1}/Itens/Lanterna de Solis.md`]: `---
type: item
campaign: "Cinzas de Valoria"
holder: "[[Lorde Kaelen Corvus]]"
rarity: "Lendário"
category: "Relíquia"
cover: "${assets}/item-lanterna.svg"
tags:
  - demo
  - reliquia
---

# Lanterna de Solis

Lamparina de latão gravada com versos solares. Emite luz quente capaz de dissipar névoas sobrenaturais quando empunhada por um devoto sincero.
`,

    [`${c1}/Itens/Selo de Cinzas.md`]: `---
type: item
campaign: "Cinzas de Valoria"
holder: "[[Seraphina]]"
rarity: "Incomum"
category: "Símbolo"
tags:
  - demo
---

# Selo de Cinzas

Anel de bronze escurecido confiado por [[Mestra Isolde]] para identificar aliados da [[Ordem do Sol Velado]].
`,

    [`${c1}/Itens/Adaga da Maré.md`]: `---
type: item
campaign: "Cinzas de Valoria"
holder: "[[Dorian Vance]]"
rarity: "Raro"
category: "Arma"
tags:
  - demo
---

# Adaga da Maré

Lâmina curva forjada em aço azulado, resgatada dos armazéns de [[Porto Cinza]]. Brilha suavemente perto de água salgada.
`,

    // PCs (including is_mine: true with dedicated folder, 5e sheet metadata, combat trackers & satellite notes)
    [`${c1}/PCs/Seraphina/Seraphina.md`]: `---
type: pc
campaign: "Cinzas de Valoria"
player: "Você"
class: "Paladina"
level: 5
status: alive
factions:
  - "[[Ordem do Sol Velado]]"
is_mine: true
character_sheet: dnd5e-v2
character_id: demo-seraphina-01
character_name: "Seraphina Solis"
character_level: 5
character_edition: "2024"
character_status: active
character_campaign: "Cinzas de Valoria"
combat:
  hp: 44
  maxHp: 48
  tempHp: 5
  ac: 18
  initiative: "+2"
  spellDc: 15
  race: "Aasimar"
  subclass: "Juramento da Aurora"
  alignment: "Leal e Bom"
  hitDiceTotal: 5
  hitDiceUsed: 1
  hitDieType: "d10"
  deathSuccesses: 0
  deathFailures: 0
trackers:
  - id: imposicao-de-maos
    label: "Imposição de Mãos"
    current: 25
    max: 25
    resetOn: long
  - id: canalizar-divindade
    label: "Canalizar Divindade"
    current: 1
    max: 1
    resetOn: short
  - id: espacos-1-nivel
    label: "Espaços 1º Nível"
    current: 3
    max: 4
    resetOn: long
  - id: espacos-2-nivel
    label: "Espaços 2º Nível"
    current: 2
    max: 2
    resetOn: long
cover: "${assets}/portrait-seraphina.svg"
gallery:
  - "${assets}/portrait-seraphina.svg"
  - "${assets}/item-lanterna.svg"
tags:
  - demo
  - paladina
---

# Seraphina Solis

Ex-guarda do templo que carrega o [[Selo de Cinzas]] e busca recuperar a [[Lanterna de Solis]] antes que o inverno eterno consuma [[Valoria]].
`,

    [`${c1}/PCs/Seraphina/Quotes.md`]: `# Citações da Seraphina

- *"Mesmo a menor brasa recusa-se a pedir licença à escuridão."* — Sessão 01
- *"Se a Casa Corvus lucra com o medo, então a luz é o maior crime que podemos cometer."* — Sessão 03
`,

    [`${c1}/PCs/Seraphina/Lembretes.md`]: `# Lembretes & Próximos Passos

- [ ] Perguntar a [[Mestra Isolde]] sobre a câmara selada sob [[Valoria]].
- [ ] Descobrir o paradeiro de [[Tarik, o Barqueiro]].
- [x] Garantir proteção para [[Vespera, a Cartógrafa]].
`,

    [`${c1}/PCs/Dorian Vance.md`]: `---
type: pc
campaign: "Cinzas de Valoria"
player: "Rafael"
class: "Ladino (Investigador)"
level: 5
status: alive
factions:
  - "[[Ordem do Sol Velado]]"
stats:
  PV: "36/36"
  CA: 15
  Iniciativa: "+4"
tags:
  - demo
---

# Dorian Vance

Ex-auditor portuário que conhece todas as brechas legais da [[Casa Corvus]]. Portador da [[Adaga da Maré]].
`,

    [`${c1}/PCs/Lyra Vento-Frio.md`]: `---
type: pc
campaign: "Cinzas de Valoria"
player: "Camila"
class: "Maga (Adivinhação)"
level: 5
status: alive
stats:
  PV: "31/31"
  CA: 13
  CD Magia: 15
tags:
  - demo
---

# Lyra Vento-Frio

Estudiosa das marés astrais que veio a [[Valoria]] investigar o comportamento anômalo do eclipse.
`,

    // Optional read-only sidecar JSON for Seraphina (automated-dnd-character-sheet format)
    [`${settings.sheetDataFolder}/demo-seraphina-01.json`]: JSON.stringify(
      {
        id: "demo-seraphina-01",
        name: "Seraphina Solis",
        race: "Aasimar",
        level: 5,
        edition: "2024",
        classSummary: "Paladina 5",
        hp: { current: 44, max: 48, temp: 5 },
        ac: 18,
      },
      null,
      2
    ),

    // =====================================================================
    // CAMPAIGN 2 — GM ROLE: O Bastião Submerso (Sistema Próprio / Ordem)
    // =====================================================================
    [`${c2}/_campanha.md`]: `---
type: campaign
title: "O Bastião Submerso"
system: "Ordem / Sistema Próprio"
role: gm
status: active
setting: "Arquipélago Abissal"
cover: "${assets}/cover-bastiao.svg"
accent: "#2d6a6a"
started: "2026-02-04"
tags:
  - demo
  - misterio
  - mestre
---

# O Bastião Submerso

Campanha de investigação marítima preparada para o **Modo Mestre**: atos, capítulos com blocos *Ler em Voz Alta*, segredos ocultáveis em modo mesa e bestiário vinculado.
`,

    [`${c2}/Sessoes/Capitulo 01.md`]: `---
type: session
campaign: "O Bastião Submerso"
number: 1
act: "Ato I — A Maré Baixa"
chapter: "Capítulo 1"
title: "O Faroleiro Silencioso"
date: "2026-02-04"
cover: "${assets}/cover-bastiao.svg"
locations:
  - "[[Estação Coral-9]]"
tags:
  - demo
  - ato-1
---

# Capítulo 01 — O Faroleiro Silencioso

> [!read-aloud] Chegada à Plataforma
> O vento salgado corta o convés enquanto o guindaste da [[Estação Coral-9]] range sem operador. As lâmpadas de emergência piscam em verde pálido sobre o aço molhado.

## Cena 1: O Pátio de Imersão

Os investigadores encontram [[Capitã Helena Prado]] tentando restabelecer a comunicação com o submarino de pesquisa.

> [!gm-secret] Verdade Oculta da Estação
> [[Doutor Arnaldo Neves]] já abriu a comporta da [[Câmara do Leviatã]] há 48 horas e está sendo influenciado pela [[Vigília Abissal]].

## Resumo da Sessão

A equipe chegou à [[Estação Coral-9]], examinou o diário de bordo rasgado e descobriu sinais de [[Sereia de Vidro]] perto das docas inferiores.
`,

    [`${c2}/Sessoes/Capitulo 02.md`]: `---
type: session
campaign: "O Bastião Submerso"
number: 2
act: "Ato I — A Maré Baixa"
chapter: "Capítulo 2"
title: "Ecos no Batiscafo"
date: "2026-02-11"
locations:
  - "[[Estação Coral-9]]"
  - "[[Câmara do Leviatã]]"
tags:
  - demo
  - ato-1
---

# Capítulo 02 — Ecos no Batiscafo

> [!read-aloud] Descida ao Abismo
> A 400 metros de profundidade, o casco estala como gelo fino. Pelas escotilhas da [[Câmara do Leviatã]], silhuetas translúcidas acompanham o feixe do holofote.

## Investigação

A [[Chave de Pressão Ômega]] abre o laboratório selado onde [[Vigilante Submerso]] foi catalogado.

> [!gm-secret] Alerta de Emboscada
> Se o grupo ativar o sonar em potência máxima, um [[Guardião de Coral]] desperta no corredor B.
`,

    [`${c2}/Sessoes/Capitulo 03.md`]: `---
type: session
campaign: "O Bastião Submerso"
number: 3
act: "Ato II — Ruptura"
chapter: "Capítulo 3"
title: "O Pacto da Profundeza"
date: "2026-02-18"
locations:
  - "[[Câmara do Leviatã]]"
tags:
  - demo
  - ato-2
---

# Capítulo 03 — O Pacto da Profundeza

> [!read-aloud] O Salão Inundado
> Colunas esculpidas antes de qualquer civilização humana sustentam uma abóbada de ar respirável. No centro, a água forma um espelho perfeito.

## Clímax do Ato II

Decisão final diante do artefato da [[Vigília Abissal]] enquanto [[Capitã Helena Prado]] tenta impedir o colapso da comporta.
`,

    // GM Campaign NPCs (1 gm_only)
    [`${c2}/NPCs/Capitã Helena Prado.md`]: `---
type: npc
campaign: "O Bastião Submerso"
status: alive
role: "Comandante da Plataforma"
location: "[[Estação Coral-9]]"
tags:
  - demo
---

# Capitã Helena Prado

Engenheira naval pragmática que tenta evacuar a tripulação remanescente da [[Estação Coral-9]].
`,

    [`${c2}/NPCs/Doutor Arnaldo Neves.md`]: `---
type: npc
campaign: "O Bastião Submerso"
status: missing
role: "Oceanógrafo Chefe"
location: "[[Câmara do Leviatã]]"
factions:
  - "[[Vigília Abissal]]"
tags:
  - demo
---

# Doutor Arnaldo Neves

Desapareceu após a última expedição de mergulho profundo levando consigo a [[Chave de Pressão Ômega]].
`,

    [`${c2}/NPCs/Vigilante Submerso.md`]: `---
type: npc
campaign: "O Bastião Submerso"
status: unknown
role: "Emissário Oculto"
location: "[[Câmara do Leviatã]]"
factions:
  - "[[Vigília Abissal]]"
gm_only: true
tags:
  - demo
  - segredo
---

# Vigilante Submerso

Entidade telepática que manipula as transmissões de rádio da [[Estação Coral-9]]. Apenas o Mestre deve ver esta ficha até a revelação do Ato II.
`,

    // GM Locations
    [`${c2}/Locais/Estação Coral-9.md`]: `---
type: location
campaign: "O Bastião Submerso"
location_type: building
cover: "${assets}/cover-bastiao.svg"
tags:
  - demo
---

# Estação Coral-9

Plataforma oceânica isolada de pesquisa geológica construída sobre uma fenda abissal.
`,

    [`${c2}/Locais/Câmara do Leviatã.md`]: `---
type: location
campaign: "O Bastião Submerso"
location_type: dungeon
parent: "[[Estação Coral-9]]"
tags:
  - demo
---

# Câmara do Leviatã

Ruína ciclópica acessível apenas pelo batiscafo da [[Estação Coral-9]].
`,

    // GM Lore & Item
    [`${c2}/Lore/Vigília Abissal.md`]: `---
type: lore
campaign: "O Bastião Submerso"
category: "Culto / Organização"
tags:
  - demo
---

# Vigília Abissal

Rede clandestina de pesquisadores que acreditam que as ruínas sob a [[Estação Coral-9]] devem ser despertadas.
`,

    [`${c2}/Itens/Chave de Pressão Ômega.md`]: `---
type: item
campaign: "O Bastião Submerso"
holder: "[[Doutor Arnaldo Neves]]"
rarity: "Único"
category: "Equipamento"
tags:
  - demo
---

# Chave de Pressão Ômega

Cilindro magnético capaz de destravar as comportas blindadas da [[Câmara do Leviatã]].
`,

    // Supplements / Global Bestiary (2 Monsters)
    [`${bestiary}/Sereia de Vidro.md`]: `---
type: monster
system: "Ordem / Sistema Próprio"
creature_type: "Aberração Marinha"
cr: "4"
campaigns:
  - "O Bastião Submerso"
cover: "${assets}/cover-bastiao.svg"
tags:
  - demo
  - bestiario
---

# Sereia de Vidro

Predadora translúcida que imita sinais de sonar e vozes de rádio para atrair mergulhadores até águas escuras.
`,

    [`${bestiary}/Guardião de Coral.md`]: `---
type: monster
system: "Ordem / Sistema Próprio"
creature_type: "Constructo Abissal"
cr: "7"
campaigns:
  - "O Bastião Submerso"
  - "Cinzas de Valoria"
cover: "${assets}/loc-valoria.svg"
tags:
  - demo
  - bestiario
---

# Guardião de Coral

Colosso mineral incrustado de cracas luminosas que protege entradas submersas contra intrusos.
`,
  };

  let created = 0;
  for (const [path, content] of Object.entries(files)) {
    await writeFileForce(app, path, content);
    created += 1;
  }

  return created;
}

async function removeFolderRecursive(
  app: App,
  folderPath: string
): Promise<number> {
  const exists = await app.vault.adapter.exists(folderPath);
  if (!exists) return 0;

  let removedCount = 0;
  const listing = await app.vault.adapter.list(folderPath);
  for (const file of listing.files) {
    await app.vault.adapter.remove(file);
    removedCount += 1;
  }
  for (const sub of listing.folders) {
    removedCount += await removeFolderRecursive(app, sub);
  }
  try {
    await app.vault.adapter.rmdir(folderPath, true);
  } catch {
    // Ignore if already removed
  }
  return removedCount;
}

export async function removeDemoCampaigns(
  app: App,
  settings: HubSettings
): Promise<number> {
  const spec = getDemoSpec(settings);
  let removed = 0;

  for (const folder of spec.rootFolders) {
    removed += await removeFolderRecursive(app, folder);
  }

  for (const sidecar of spec.sidecarFiles) {
    if (await app.vault.adapter.exists(sidecar)) {
      await app.vault.adapter.remove(sidecar);
      removed += 1;
    }
  }

  return removed;
}
