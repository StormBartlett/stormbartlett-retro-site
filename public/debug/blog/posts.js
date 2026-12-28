/*
 * Dummy posts for the test. `[[id]]` or `[[id|other words]]` links to another entry; every line, backlink
 * and quoted sentence in the interface comes from these links, so nothing else has to be kept in step.
 *
 * at      place on the map, in the 860 x 540 world of data.js
 * topics  how much of the entry is about agents, interfaces, graphics and the web, 0..1
 */
export const GROUPS = [
  { id: "agents", label: "Agents", at: [150, 26] },
  { id: "interfaces", label: "Interfaces", at: [640, 26] },
  { id: "graphics", label: "Graphics", at: [650, 272] },
  { id: "simulation", label: "Simulation", at: [170, 322] },
];

export const ENTRIES = [
  {
    id: "checks", kind: "POST", group: 0, at: [92, 82], short: "Check the work", title: "Give an agent a way to check its work", date: "2026-12-20", topics: [1, 0.2, 0.1, 0.3],
    line: "An agent that can run the test and look at the picture needs far fewer corrections.",
    body: [
      "Most bad output I get from an [[agent]] has the same cause. It could not see the result, so it told me what it hoped had happened.",
      "The fix is dull. Give it a command that fails when the work is wrong. For code that is a test. For a page it is a screenshot that the agent has to open and describe.",
      "I write the command into a [[skillfile|skill file]], so I do not have to repeat it. The next session starts with the check already in its [[context]].",
      "It matters more when several of them work at once. [[parallel|Three agents in one repo]] is what happened before I had this rule.",
    ],
  },
  {
    id: "parallel", kind: "POST", group: 0, at: [262, 64], short: "Three agents", title: "Three agents, one repo", date: "2026-12-23", topics: [1, 0, 0, 0.5],
    line: "One of them ran git checkout and deleted an hour of another one's work.",
    body: [
      "I gave three agents three separate jobs in the same folder. Two of them finished. The third saw changes it did not recognise and tidied them away with git checkout.",
      "Nobody was wrong, exactly. Each [[agent]] only knew its own job, and the folder was the one thing they shared.",
      "Now each one gets its own [[worktree]]. Merging is a small chore at the end, and I would rather have the chore.",
      "The other half of the answer is [[checks|a check that each agent can run]] before it says it is done.",
    ],
  },
  {
    id: "skills", kind: "POST", group: 0, at: [84, 178], short: "SKILL.md", title: "What goes in a SKILL.md", date: "2026-11-30", topics: [0.9, 0.1, 0, 0.3],
    line: "Only what the model would get wrong without it.",
    body: [
      "My first [[skillfile|skill files]] were long. They explained what a component is and why tests are good. The model already knew.",
      "Everything in the file takes room in the [[context]], so I now ask one question for each line: what goes wrong if I delete this? If the answer is nothing, it goes.",
      "What stays is local. The port the dev server uses. The command that rebuilds the models. The folder nobody may touch.",
      "The best line in any of mine is the one that says how to [[checks|check the work]].",
    ],
  },
  {
    id: "voice", kind: "POST", group: 0, at: [340, 162], short: "Talk to it", title: "Talking to a desktop", date: "2026-12-18", topics: [0.7, 0.8, 0, 0.5],
    line: "Voice is good for “open that” and bad for “a bit to the left”.",
    body: [
      "The 2029 desktop on this site has a microphone button. You say what you want and it opens, closes or tidies the windows.",
      "Naming a thing is faster than finding it, so voice wins there. Placing a thing is a job for a hand. I stopped trying to make one do the work of the other.",
      "It does not need a large model. A short list of commands answers at once, and an [[agent]] is only useful when the request has more than one step.",
      "The button only exists in the last of [[years|the four computers]], because a microphone on a 1984 Mac would be a lie.",
    ],
  },
  {
    id: "notes", kind: "POST", group: 0, at: [446, 90], short: "Linked notes", title: "Notes that link themselves", date: "2026-10-12", topics: [0.7, 0.6, 0, 0.4],
    line: "I never go back to file a note. The link has to be there when I finish typing.",
    body: [
      "Folders ask you to decide where a note belongs before you know what it is about. Links do not.",
      "A [[backlink]] is the useful direction. When I open a name I want to see every note that mentioned it, with the sentence around it.",
      "This page works the same way. Nobody drew the lines on the map. They come from the words in the posts, and [[zoom|zooming in]] on one shows who mentions it.",
    ],
  },
  {
    id: "agent", kind: "TERM", group: 0, at: [212, 152], short: "Agent", title: "Agent", topics: [1, 0, 0, 0],
    line: "A model in a loop: it picks a tool, reads the result and picks again.",
    body: ["A model in a loop. It picks a tool, reads the result and picks again until it decides that the job is done.", "What it knows about the job is whatever is in its [[context]] at that moment."],
  },
  {
    id: "context", kind: "TERM", group: 0, at: [86, 262], short: "Context window", title: "Context window", topics: [1, 0, 0, 0],
    line: "All the text a model can see at one time.",
    body: ["All the text a model can see at one time: the instructions, the conversation, the files it has read and what its tools answered.", "It has a limit, so an [[agent]] that reads everything soon forgets why it started."],
  },
  {
    id: "skillfile", kind: "TERM", group: 0, at: [234, 228], short: "Skill file", title: "Skill file", topics: [1, 0, 0, 0.2],
    line: "Written instructions that an agent loads when a job needs them.",
    body: ["A Markdown file with instructions for one kind of job. The [[agent]] sees its name and one line about it, and loads the rest when the job comes up.", "[[skills|What goes in a SKILL.md]] is about what to leave out."],
  },
  {
    id: "worktree", kind: "TERM", group: 0, at: [420, 28], short: "Worktree", title: "Git worktree", topics: [0.5, 0, 0, 0.6],
    line: "A second folder with its own branch, from the same repository.",
    body: ["A second folder with its own branch, from the same repository. Two people, or two [[agent|agents]], can work at once and never see each other's half-finished files."],
  },
  {
    id: "zoom", kind: "POST", group: 1, at: [604, 82], short: "Zoom to read", title: "Zoom is the back button", date: "2026-12-29", topics: [0, 1, 0.3, 0.6],
    line: "This page has no pages. You move closer to a post until you can read it.",
    body: [
      "This is a copy of Continuous UI by Sun Chuánqí, with my posts inside. The idea is his and it is a very good one.",
      "A normal blog is a list and a set of pages. You lose the list when you open a page. Here the list, the summary and the post are one object at three distances, which is called [[semanticzoom|semantic zoom]].",
      "The lines are links. When one post mentions another, or a term, a line runs between them, and the other end gets a [[backlink]].",
      "It suits the 2029 glasses best. Each card is a drop of [[glass]], and the ones that are linked run together when they come close.",
    ],
  },
  {
    id: "years", kind: "POST", group: 1, at: [772, 118], short: "Four computers", title: "One desktop, four computers", date: "2026-12-14", topics: [0, 1, 0.5, 0.8],
    line: "The windows are the same HTML in 1984, 2001, 2026 and 2029. Only the CSS knows the year.",
    body: [
      "I wanted a site that changes its age. The first plan was four designs. The second plan was one desktop and four style sheets, and that is the one I finished.",
      "Every window, menu and icon has a single version in the page. A year is about a hundred variables: the font, the edges, how a button looks when you press it.",
      "The rule was that nothing moves when you change the year. An open window stays open, in the same place, and gets older.",
      "Two years needed real work: the [[curved|curved monitor]] of 2026 and the [[glass]] of 2029.",
    ],
  },
  {
    id: "curved", kind: "POST", group: 1, at: [760, 208], short: "Curved screen", title: "Real HTML on a curved monitor", date: "2026-11-21", topics: [0, 0.6, 1, 0.8],
    line: "A browser cannot bend a page. It can tilt sixteen flat strips of one.",
    body: [
      "The monitor on the 2026 desk is curved, and the desktop on it is live HTML. You can select the text. CSS has no way to bend an element, so I had to cheat.",
      "The background is cut into 16 narrow strips. Each window and icon is one flat piece. Every piece gets its own [[matrix|projective matrix]], which lays it on the glass at its own place.",
      "The browser still knows where everything is, so clicks land where they should. A texture would have looked the same and lost all of that.",
      "It does cost something when the camera moves, which is why I care about the [[frame|frame budget]].",
    ],
  },
  {
    id: "semanticzoom", kind: "TERM", group: 1, at: [772, 52], short: "Semantic zoom", title: "Semantic zoom", topics: [0, 1, 0.2, 0.2],
    line: "Closer shows more information, not larger pixels.",
    body: ["When you come closer you get more information, not larger pixels. A map does it: first countries, then roads, then house numbers.", "[[zoom|This page]] does it with posts: a name, then a summary, then the text."],
  },
  {
    id: "backlink", kind: "TERM", group: 1, at: [560, 162], short: "Backlink", title: "Backlink", topics: [0.2, 0.8, 0, 0.6],
    line: "The other end of a link: who mentions this page.",
    body: ["The other end of a link. A normal link says where you can go. A backlink says who sent people here.", "[[notes|Notes that link themselves]] depends on them."],
  },
  {
    id: "glass", kind: "POST", group: 2, at: [600, 330], short: "Glass", title: "Glass that bends the page", date: "2026-12-22", topics: [0, 0.5, 1, 0.5],
    line: "A blur is not glass. Glass moves what is behind it.",
    body: [
      "Frosted panels on the web are a blur and a white border. Real glass does something else at its edge: it moves the picture. That is [[refraction]], and once you have seen it the blur looks like plastic.",
      "So I wrote a small library. Each pane has a rounded rim, the rim has a slope, and the slope says how far the picture behind it moves.",
      "Two panes that come close flow into one with a [[smoothmin|smooth minimum]]. That is where menus come from on the 2029 desktop: they pour out of the bar.",
      "It is one draw call, about 2 ms, so it leaves room in the [[frame|frame budget]] for the rest of the scene.",
    ],
  },
  {
    id: "rust", kind: "POST", group: 2, at: [436, 316], short: "Rust renderer", title: "A renderer in Rust, with a way back", date: "2026-12-05", topics: [0, 0, 1, 0.7],
    line: "The desk is drawn in Rust when the browser can do it, and by three.js when it cannot.",
    body: [
      "The 3D desk has two renderers. The first is Rust, compiled to [[wasm|WebAssembly]], and it talks to the graphics card through [[webgpu|WebGPU]]. The second is plain WebGL.",
      "I expected the speed to be the reason. The better reason was control: I know what every pass does, and I can remove one.",
      "The way back matters as much. If WebGPU is missing or fails, the page changes to WebGL and nobody has to read an error message.",
      "Both draw the same models, the same coffee and the same [[curved|curved monitor]]. I test both, because the one you do not look at is the one that breaks.",
    ],
  },
  {
    id: "refraction", kind: "TERM", group: 2, at: [756, 300], short: "Refraction", title: "Refraction", topics: [0, 0, 1, 0],
    line: "Light changes direction when it goes from air into glass.",
    body: ["Light changes direction when it goes from air into glass. How much depends on the angle, so flat glass changes little and a curved rim changes a lot.", "It is what makes [[glass]] look like glass."],
  },
  {
    id: "smoothmin", kind: "TERM", group: 2, at: [766, 384], short: "Smooth minimum", title: "Smooth minimum", topics: [0, 0.1, 1, 0],
    line: "A way to join two shapes with a soft neck between them.",
    body: ["Describe two shapes by the distance to their edges and take the smaller number: you get both shapes. Take a smooth version of the smaller number and they join with a soft neck, like two drops.", "It is one line in the shader for the [[glass]]."],
  },
  {
    id: "matrix", kind: "TERM", group: 2, at: [600, 238], short: "Projective matrix", title: "Projective matrix", topics: [0, 0.2, 1, 0.4],
    line: "Sixteen numbers that put a flat page into a room.",
    body: ["Sixteen numbers that move a flat thing into a 3D room and then onto your screen, with the far side smaller than the near side. CSS calls it matrix3d.", "The [[curved|curved monitor]] uses one for every window."],
  },
  {
    id: "webgpu", kind: "TERM", group: 2, at: [596, 424], short: "WebGPU", title: "WebGPU", topics: [0, 0, 1, 0.8],
    line: "The newer way for a web page to use the graphics card.",
    body: ["The newer way for a web page to use the graphics card. It can also do general calculation there, which WebGL cannot do well."],
  },
  {
    id: "wasm", kind: "TERM", group: 2, at: [436, 404], short: "WebAssembly", title: "WebAssembly", topics: [0, 0, 0.7, 1],
    line: "A small, fast format that lets a browser run Rust or C.",
    body: ["A small, fast format that lets a browser run code written in Rust, C or other languages. It cannot touch the page by itself, so it usually works beside JavaScript."],
  },
  {
    id: "frame", kind: "TERM", group: 2, at: [690, 492], short: "Frame budget", title: "Frame budget", topics: [0, 0.3, 1, 0.6],
    line: "16.6 milliseconds, and everything has to fit.",
    body: ["A screen that shows 60 pictures a second gives you 16.6 milliseconds for each one. Script, layout, simulation and drawing all have to fit.", "One slow part is enough to miss it, and people feel a missed frame before they can say what is wrong."],
  },
  {
    id: "sand", kind: "POST", group: 3, at: [256, 380], short: "Falling sand", title: "Falling sand, one cell at a time", date: "2026-09-26", topics: [0, 0.2, 0.9, 0.5],
    line: "A grain of sand has one rule: go down, or go down and sideways.",
    body: [
      "The first version of my sand game was a grid and one rule. If the cell below is empty, move there. If not, try the cell beside it. That already makes piles.",
      "It is a [[automaton|cellular automaton]], so each cell only looks at its neighbours. Water is the same rule with one more direction.",
      "The order matters more than I thought. Go through the grid from the top and one grain falls the whole way in a single frame.",
      "A large grid does not fit in the [[frame|frame budget]] on a processor, but it is the perfect job for [[webgpu|WebGPU]].",
    ],
  },
  {
    id: "coffee", kind: "POST", group: 3, at: [94, 378], short: "Milk foam", title: "The coffee took longer than the computer", date: "2026-12-11", topics: [0, 0.2, 1, 0.1],
    line: "You can stir the foam. Nobody asked for that.",
    body: [
      "There is a cup of coffee on the desk. It was meant to be an object. Then I moved the cup, the foam did not move, and it looked dead.",
      "So the foam is a small simulation now. It drags, it tears, and it does not go back to the pattern it had.",
      "It taught me the same thing as [[sand|the sand game]]: one simple rule that reacts beats a detailed picture that does not.",
      "It runs only when the cup moves. The rest of the time it costs nothing, which is the easiest way to respect a [[frame|frame budget]].",
    ],
  },
  {
    id: "automaton", kind: "TERM", group: 3, at: [150, 466], short: "Cellular automaton", title: "Cellular automaton", topics: [0, 0, 0.8, 0.3],
    line: "A grid where each cell follows its neighbours.",
    body: ["A grid of cells. In every step each cell looks at its neighbours and changes by a fixed rule. Simple rules can make patterns that nobody designed.", "[[sand|Falling sand]] is one."],
  },
];
