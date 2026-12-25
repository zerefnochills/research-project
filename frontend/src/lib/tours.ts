/** Guided tours, one per page. A step points at an element with `data-tour="<target>"`;
 *  a step without a target (or whose target is hidden, e.g. on a phone) shows centred. */
export interface TourStep { target?: string; title: string; body: string }

export const TOURS: Record<string, TourStep[]> = {
  '/': [
    { title: 'Welcome', body: 'This site runs a living experiment: a world of small simulated creatures that are born, eat, have offspring and die, all on their own. This short tour shows you around.' },
    { target: 'hero-world', title: 'Live, right now', body: 'The moving shapes behind the title are not a video. Each one is a creature with its own inherited genome, running live on the server.' },
    { target: 'how', title: 'How it works', body: 'Scroll through five short steps that follow real creatures from this world. Nothing in them is made up.' },
    { target: 'destinations', title: 'Where to go next', body: 'Watch the world live, help choose which creatures thrive, explore its history, or read what the experiment has found.' },
    { target: 'help-button', title: 'Help is always here', body: 'Open Help on any page for a tour of that page and a glossary of every word used on the site.' },
  ],
  '/observatory': [
    { title: 'The observatory', body: 'You are looking at a live world. Every coloured shape is a creature; the pale specks are food.' },
    { target: 'world', title: 'Move around', body: 'Drag to look around, scroll or pinch to zoom in. Zoom in far enough and you will see each creature’s full shape and colours.' },
    { target: 'world', title: 'Pick a creature', body: 'Click or tap any creature to follow it. You will see its energy, age and how many offspring it has had.' },
    { target: 'stats', title: 'The world at a glance', body: 'How many creatures are alive, how many were just born or died, and how varied they are. Hover a dotted word to see what it means.' },
    { target: 'feed', title: 'What is happening', body: 'Milestones appear here as they happen: population crashes, recoveries, family lines dying out, new generations.' },
    { target: 'view-panel', title: 'Other worlds', body: 'Switch between worlds here. The research worlds run the actual experiment, side by side.' },
    { target: 'time', title: 'Time controls', body: 'In the public practice world you can pause or speed up time. The research worlds always run at their own pace.' },
    { target: 'species', title: 'Species', body: 'Creatures with similar genes are grouped into species. New species appear only when part of a group drifts far enough apart; nobody designs them. Click one to find a typical member.' },
  ],
  '/chamber': [
    { title: 'Choosing', body: 'Here you take part in the experiment. You will see four creatures and pick the one you find most beautiful.' },
    { target: 'consent', title: 'Practice or research', body: 'Practice first if you like: practice picks never count. Research picks give real energy to real creatures in the experiment.' },
    { target: 'recorded', title: 'What we keep', body: 'No name, email, camera or location. Only an anonymous random ID, what you were shown and what you picked.' },
  ],
  '/chamber#trial': [
    { target: 'candidates', title: 'Look first', body: 'The four creatures are shown at the same scale, in random order. Watch them for a few seconds; the bar fills while you look.' },
    { target: 'candidates', title: 'Then choose', body: 'Click the one you find most visually appealing, or press 1 to 4. Your pick receives a fixed gift of energy inside the world.' },
    { target: 'skip', title: 'Not sure?', body: 'Skipping is always fine. A skip tells us as much as a pick.' },
    { target: 'picks', title: 'Your picks', body: 'The creatures you chose this session collect here. Over many visitors, these choices may shape how the population evolves.' },
  ],
  '/archive': [
    { title: 'History', body: 'Everything that has happened in a world is recorded. This page lets you travel back through it.' },
    { target: 'timeline', title: 'The timeline', body: 'The line shows how a measure changed over time. Orange marks are milestones; click anywhere to jump to that moment.' },
    { target: 'snapshot', title: 'Go back in time', body: 'See the whole world as it was at a save point, then press Replay to watch it play forward moment by moment.' },
    { target: 'events', title: 'Milestones', body: 'Each entry was triggered by a measured number crossing a threshold. None are written by hand.' },
    { target: 'lineage', title: 'Families', body: 'Pick a creature to see its ancestors in order, and how their looks drifted over the generations.' },
  ],
  '/research': [
    { title: 'Research', body: 'This page explains the experiment, what we expect, and what has actually been measured so far.' },
    { target: 'plain', title: 'The short version', body: 'Start here for a plain-language summary. The details below are written for researchers.' },
  ],
  '/story': [
    { target: 'story-label', title: 'This one is a game', body: 'Life Story is a scripted pixel life-simulation for fun. Its eras are a script and its people are invented, so nothing here counts as research data.' },
    { target: 'story-world', title: 'A whole world', body: 'Sky, sea, land and the ground beneath. Life starts as cells in the sea, then animals, then people who camp, wander and finally build villages.' },
    { target: 'story-eras', title: 'Eras', body: 'The story moves through five eras as time passes and the population grows.' },
    { target: 'story-controls', title: 'Your controls', body: 'Pause, speed up, zoom, or start a brand-new world. Click anyone in the world to follow their life.' },
  ],
  '/evolve': [
    { title: 'Evolve: a game', body: 'Start as one microscopic cell and see where your lineage goes. It is a game with its own simulation, separate from the experiment.' },
  ],
  '/evolve#play': [
    { target: 'evolve-status', title: 'You', body: 'Your form, your species, your generation, and your energy. Eat to stay alive; when energy runs out, you die.' },
    { target: 'evolve-divide', title: 'Divide', body: 'With enough energy, divide. You choose one change your offspring inherit, and every change has a cost.' },
    { target: 'evolve-panels', title: 'Your DNA and family', body: 'See every gene, your line of ancestors, the tree of life and the timeline. In the timeline you can rewind and branch into alternate timelines.' },
    { target: 'evolve-time', title: 'Time', body: 'Pause, speed up, zoom and save. Your senses start dim and grey; evolve eyes and nerves and this screen grows with you.' },
  ],
  '/evolve#planet': [
    { target: 'planet-time', title: 'Deep time', body: 'Each second, a million years pass. Pause, speed up, split the planet into parallel worlds, or (with a large brain) glimpse a possible future.' },
    { target: 'planet-map', title: 'The planet', body: 'Continents drift and climates change. Land is bare rock until plants reach it. Orange dots show where your lineage lives; click anywhere to see who lives there.' },
    { target: 'planet-tools', title: 'Shape the planet', body: 'Spend influence to warm or cool the world, move the seas, speed up drift, add oxygen, or even call an asteroid. Every change has knock-on effects.' },
    { target: 'planet-panels', title: 'Life', body: 'The tree of life, each species in detail (anatomy, how it evolved, and its world through its own senses), climate records and the timeline with rewind.' },
  ],
  '/evolve#life': [
    { target: 'life-scene', title: 'Your world', body: 'Where you are and who is with you, seen as you perceive it: blurry and grey as a newborn, clear later, a little dimmer in old age.' },
    { target: 'actions', title: 'Your year', body: 'Each year you have a few things to do. They shape your health, mind, friendships and personality. Then age up a year.' },
    { target: 'life-narrator', title: 'Your story', body: 'Events and choices arrive as you grow. The rewind tab lets you live a different life from any earlier moment.' },
  ],
  '/organism': [
    { title: 'One creature', body: 'Everything known about one creature: how it looks, what it inherited, how its energy changed and who its family is.' },
    { target: 'specimen', title: 'Its appearance', body: 'Drawn directly from its genome. The same genes always produce the same look.' },
    { target: 'genes', title: 'Its genes', body: 'Each bar is one gene. Orange bars changed by mutation when it was born.' },
    { target: 'family', title: 'Its family', body: 'Each line is one life, from birth to death, in that creature’s own colour. Click any line to visit that relative.' },
  ],
}

export function tourKeyFor(pathname: string, hash = ''): string | null {
  if (pathname.startsWith('/organism/')) return '/organism'
  if (hash && TOURS[pathname + hash]) return pathname + hash
  return TOURS[pathname] ? pathname : null
}
