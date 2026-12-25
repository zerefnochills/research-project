/** Plain-language explanations of every technical word the interface uses.
 *  Keep each definition true to the simulation (see SIMULATION.md / GENETICS.md). */
export interface Entry { term: string; short: string; more?: string }

export const GLOSSARY: Record<string, Entry> = {
  organism: { term: 'Organism', short: 'One simulated creature. It moves, eats, uses energy, has offspring and eventually dies. Nobody controls it.' },
  genome: { term: 'Genome', short: 'The list of inherited numbers that decides how a creature looks and behaves: its colour, shape, size, speed and the wiring of its tiny brain.', more: 'Each creature has 31 visible and behavioural traits plus 123 brain connections.' },
  gene: { term: 'Gene', short: 'One number in the genome, for example how saturated the colour is or how fast the creature can move.' },
  mutation: { term: 'Mutation', short: 'A small random change when a genome is copied to a child. Most are tiny; a few are large.', more: 'Mutation is the only source of new variation. Nobody designs it.' },
  generation: { term: 'Generation', short: 'How many parent-to-child steps separate a creature from the original founders. Generation 50 means 50 ancestors back to the start.' },
  energy: { term: 'Energy', short: 'The creature’s fuel. It gains energy by eating food and loses it by living, moving and carrying ornaments. At zero it dies.' },
  food: { term: 'Food', short: 'Small specks that regrow over time in a few rich patches. Creatures must find them to survive.' },
  reproduction: { term: 'Reproduction', short: 'When a grown creature has stored enough energy, it splits off a child that gets part of its energy and a slightly mutated copy of its genome.' },
  selection: { term: 'Selection', short: 'Whatever makes some creatures leave more offspring than others. Here it is finding food and, in some worlds, being chosen by people.' },
  'human selection': { term: 'Human selection', short: 'In the human-selection world, the creature a visitor picks as most beautiful gets a fixed gift of energy. That can help it survive and have offspring. Nothing else about it changes.' },
  ornament: { term: 'Ornament', short: 'Decorative features such as glowing spots, frills and patterns. In most worlds they cost energy to maintain, just like in nature.' },
  species: {
    term: 'Species',
    short: 'A group of creatures whose genes are close to each other. Babies belong to their parent\'s species; when part of a species drifts far enough away, it is counted as a new one.',
    more: 'Measured, not designed: every 250 ticks the simulation checks how far each creature\'s genes are from its species\' average. The names are made-up labels.',
  },
  'life stage': {
    term: 'Life stage',
    short: 'Young creatures cannot have offspring yet. Elders are in the last fifth of their natural lifespan, which is set by their genes.',
  },
  'alternate timeline': {
    term: 'Alternate timeline',
    short: 'In the Evolve game, rewinding and then playing differently starts a new branch of history. The old future is kept, so you can compare what happened.',
  },
  lineage: { term: 'Family line', short: 'A creature together with all its descendants. Founder lineages trace back to one of the original creatures.' },
  'founder lineages': { term: 'Family lines left', short: 'How many of the original founders still have living descendants. It can only go down: lines die out, and none are ever added.' },
  'genetic diversity': { term: 'Genetic variety', short: 'How different the living creatures’ genomes are from each other. High means a mixed population; low means they are becoming alike.' },
  'foraging efficiency': { term: 'Feeding success', short: 'How much food energy the creatures collect for each unit of distance they travel. Higher means they find food with less wandering.' },
  step: { term: 'Steps (in milestones)', short: 'Milestones measure change in steps. One step is how much a trait naturally varied among the very first creatures, so “3 steps” is a large, clear change.' },
  tick: { term: 'Tick', short: 'One step of simulated time. Every creature senses, decides, moves and eats once per tick. Roughly 30 ticks pass each second.' },
  universe: { term: 'World', short: 'One separate simulated ecosystem. The experiment runs several worlds side by side from the same start so they can be compared fairly.' },
  checkpoint: { term: 'Save point', short: 'A complete snapshot of a world at one moment. From it the world can be restored or replayed exactly.' },
  replay: { term: 'Replay', short: 'Re-running the simulation from a save point. Because it is deterministic, the replay matches the original exactly, and the site checks that it does.' },
  deterministic: { term: 'Deterministic', short: 'Given the same start and the same choices, the simulation always produces exactly the same result. That is what makes replays and fair comparisons possible.' },
  synthetic: { term: 'Synthetic chooser', short: 'A simple computer rule (for example “always prefer symmetry”) used to test the experiment. Its results are always labelled and never presented as human preference.' },
  control: { term: 'Control world', short: 'A world that gets the same amount of extra energy as the human-selection world, but given to random creatures. Comparing the two shows what human taste adds.' },
  'neural network': { term: 'Tiny brain', short: 'A small network of 8 artificial neurons that turns what the creature senses into movement. Its connection strengths are genes, so behaviour is inherited too.' },
  extinction: { term: 'Extinction', short: 'When every creature in a world has died. It is allowed to happen, and nobody restarts the world behind the scenes.' },
}

export const glossaryList = () => Object.values(GLOSSARY).sort((a, b) => a.term.localeCompare(b.term))
