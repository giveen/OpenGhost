(() => {
window.AgentToolSchemas = ({ SHELL }) => {
const fn = (name, description, properties, required = []) => ({
 type: 'function',
 function: { name, description, parameters: { type: 'object', properties, required } },
});

const MCP_RESOURCE_SCHEMAS = [
 fn('mcp_list_resources', 'List readable resources exposed by connected MCP servers.', {}),
 fn('mcp_read_resource', 'Read an MCP resource by its server name or id and URI.', {
  server: { type: 'string', description: 'MCP server name or id' },
  uri: { type: 'string', description: 'Resource URI' },
 }, ['server', 'uri']),
];

const MCP_PROMPT_SCHEMAS = [
 fn('mcp_list_prompts', 'List reusable prompt templates exposed by connected MCP servers.', {}),
 fn('mcp_get_prompt', 'Fetch an MCP prompt template by server name or id and prompt name.', {
  server: { type: 'string', description: 'MCP server name or id' },
  name: { type: 'string', description: 'Prompt name' },
  arguments: { type: 'object', description: 'Prompt arguments object' },
 }, ['server', 'name']),
];

// Commands and file changes say in plain words what they do: that sentence heads the card the user answers.
const PURPOSE = what => ({ type: 'string', description: `What this ${what} does, as one short plain sentence in the user's language for someone who can't read code, e.g. "See which files are in the Downloads folder". The user reads it when asked to allow it.` });

const SCHEMAS = [
 fn(SHELL.tool, SHELL.about, {
  command: { type: 'string', description: SHELL.command },
  description: PURPOSE('command'),
  timeout: { type: 'integer', description: 'Seconds before the command is stopped, 120 by default, 900 at most' },
 }, ['command', 'description']),
 fn('read_file', 'Read a text file or the text of a PDF, or look at an image: PNG, JPEG, WebP, GIF, BMP, ICO and AVIF files come back as a picture you can see. Text comes as up to 2000 lines; for longer files pass offset (first line, starting at 1) and limit.', {
  path: { type: 'string', description: 'File path, relative to the project folder or absolute' },
  offset: { type: 'integer', description: 'First line to read, starting at 1' },
  limit: { type: 'integer', description: 'How many lines to read' },
 }, ['path']),
 fn('pdf_pages', 'Look at pages of a PDF as pictures. The text of a PDF does not carry its photos, charts, drawings, formulas, the layout of its tables, scanned pages or handwriting: they are only there to be seen. One call shows up to 6 pages.', {
  path: { type: 'string', description: 'PDF file, relative to the project folder or absolute' },
  pages: { type: 'string', description: 'Which pages, counted from 1: "3", "1-4" or "2, 5, 9"' },
 }, ['path', 'pages']),
 fn('write_file', 'Create a file or replace all of its content. Missing folders are created. To change part of an existing file use edit_file.', {
  path: { type: 'string', description: 'File path, relative to the project folder or absolute' },
  content: { type: 'string', description: 'The complete new content of the file' },
  description: PURPOSE('file'),
 }, ['path', 'content']),
 fn('edit_file', 'Replace an exact piece of text in an existing file. old_string must match the file exactly, including spaces and indentation, and be unique in it unless replace_all is true. Read the file before editing it.', {
  path: { type: 'string', description: 'File path, relative to the project folder or absolute' },
  old_string: { type: 'string', description: 'The exact text to replace' },
  new_string: { type: 'string', description: 'The text to put instead' },
  replace_all: { type: 'boolean', description: 'Replace every occurrence instead of exactly one' },
  description: PURPOSE('change'),
 }, ['path', 'old_string', 'new_string']),
 fn('video_frames', 'Look inside a video: takes still frames from it and shows them to you as pictures, with the duration, the resolution and whether there is sound. Frames are spread evenly over the whole video or over start to end, or taken at exact times. The built-in decoder reads mp4, mov, webm and mkv with H.264, VP8, VP9 or AV1. Start with a few frames over the whole video, then look closer at the moments that matter. To split a video into image files, pass save_to.', {
  path: { type: 'string', description: 'Video file, relative to the project folder or absolute' },
  count: { type: 'integer', description: 'How many frames, 8 by default. You see at most 24; with save_to up to 600 are saved' },
  start: { type: 'number', description: 'Start of the part to look at, in seconds' },
  end: { type: 'number', description: 'End of the part to look at, in seconds' },
  times: { type: 'array', items: { type: 'number' }, description: 'Exact moments in seconds, instead of count' },
  save_to: { type: 'string', description: 'Folder to save the frames into as full-size PNG files' },
 }, ['path']),
 fn('list_files', 'Show files and folders as a tree with sizes. Heavy folders like node_modules and .git are listed but not expanded.', {
  path: { type: 'string', description: 'Folder to list, the project folder by default' },
  depth: { type: 'integer', description: 'How many levels deep, 2 by default, 6 at most' },
 }),
 fn('git', 'Run git in the project folder, for example ["status"], ["switch", "-c", "feature/dark-theme"], ["commit", "-m", "…"], ["log", "--oneline", "-10"]. For a project, as the instructions on Git and branches say: a branch of its own for each feature or fix, each checked step committed there; a repository started only after the user said yes to it; finished branches merged into the main branch only for a release, offered with ask_user and done on the user\'s yes; never push, clone or install Git unless the user says so. Stage only this task\'s own changes, preserving pre-existing edits and other agents\' work.', {
  args: { type: 'array', items: { type: 'string' }, description: 'Arguments after the word git, one per item' },
  description: PURPOSE('git command'),
 }, ['args', 'description']),
 fn('web_search', 'Search the internet. Returns titles, links and short snippets of the top results.', {
  query: { type: 'string', description: 'What to search for' },
 }, ['query']),
 fn('fetch_url', 'Open a web page or an API address and return its readable text: HTML turns into plain text with headings, lists and links, JSON and text come as they are. Long pages come in parts, pass start to read further.', {
  url: { type: 'string', description: 'Full http or https address' },
  start: { type: 'integer', description: 'Character to start from when reading a long page further' },
 }, ['url']),
 fn('find_media', 'Find pictures or videos on the internet to show in the answer: a dish, a place, a game, a product, someone\'s work, how a thing is done. For each one it returns a ready line of Markdown to copy into the answer: a picture with the page it is from, or a link to a YouTube video with its name, author and length. The app shows such lines as pictures to leaf through and as video cards with previews.', {
  query: { type: 'string', description: 'What to look for, in the language it is found best in' },
  kind: { type: 'string', enum: ['pictures', 'videos'], description: 'pictures by default' },
  count: { type: 'integer', description: 'How many to return, 6 by default, 12 at most' },
 }, ['query']),
 fn('show_pictures', 'Show the user pictures in the chat right away and go on working: what you see in the built-in browser (the whole screen, a part of it, or the picture of an element), a picture on the internet by its address, or an image file on this computer. The user may watch the browser panel but cannot look closer there without taking it from you, and does not see it at all while it is closed; these pictures stay in the chat and open large. They go into your answer where you are in it, under the words you have written so far.', {
  pictures: {
   type: 'array', minItems: 1, maxItems: 8, description: 'The pictures, shown together in this order. Each comes from one place: ref, or a part of the screen (x, y, width, height), or photos, or url, or path; with none of them, the whole screen of the browser.',
   items: {
    type: 'object',
    properties: {
     caption: { type: 'string', description: 'What it shows and why it matters, short, in the user\'s language: "Front pads Brembo P 85 020, 2 940 ₽, fit your car"' },
     ref: { type: 'integer', description: 'Browser: an element [number] from the latest snapshot. Its picture is shown at the largest size the site has: the photo in a product card or a link, an image, a background picture' },
     x: { type: 'number', description: 'Browser: left of a part of the screen, in page pixels as read from a screenshot' },
     y: { type: 'number', description: 'Browser: top of that part' },
     width: { type: 'number', description: 'Browser: width of that part' },
     height: { type: 'number', description: 'Browser: height of that part' },
     photos: { type: 'integer', description: 'Browser: the main photos of the page open now, as many as this (1 to 8): the gallery of the listing, product, car or place you are on, the largest first, also those it shows one at a time. Needs no ref and no screenshot; the caption goes with all of them' },
     url: { type: 'string', description: 'The full address of a picture on the internet' },
     path: { type: 'string', description: 'An image file on this computer: png, jpg, webp, gif, bmp, avif, tiff' },
    },
    required: ['caption'],
   },
  },
 }, ['pictures']),
 fn('browser_navigate', 'Open a page in the built-in browser, the panel on the right of the app where the user\'s own logins live. Returns a snapshot of the screen: text, and the elements you can use, each with a [number].', {
  url: { type: 'string', description: 'An address (https://example.com or example.com), a local file path, words to search on Google, or back, forward, reload' },
 }, ['url']),
 fn('browser_snapshot', 'Describe what the page in the built-in browser shows right now: text, and the elements you can use with their [numbers]. Only what is on screen, unless full is true.', {
  full: { type: 'boolean', description: 'Cover the whole page, not only the visible part' },
 }),
 fn('browser_click', 'Click in the built-in browser like a person with a mouse: pass ref, the [number] from the latest snapshot, or x and y in page pixels read from a screenshot. Returns the new snapshot.', {
  ref: { type: 'integer', description: 'Element [number] from the latest snapshot' },
  x: { type: 'number', description: 'Horizontal position in page pixels, instead of ref' },
  y: { type: 'number', description: 'Vertical position in page pixels, instead of ref' },
  double: { type: 'boolean', description: 'Double click' },
 }),
 fn('browser_type', 'Type into a field in the built-in browser: clicks field ref, replaces its text and types like a keyboard. submit true presses Enter after. Without ref it types where the focus is.', {
  ref: { type: 'integer', description: 'Field [number] from the latest snapshot' },
  text: { type: 'string', description: 'What to type' },
  submit: { type: 'boolean', description: 'Press Enter after typing' },
  clear: { type: 'boolean', description: 'false keeps the text already in the field and adds to it' },
 }, ['text']),
 fn('browser_select', 'Choose an option of a dropdown list (a select element) in the built-in browser by its visible text or value. Menus built from other elements are opened with a click and chosen with a click.', {
  ref: { type: 'integer', description: 'The list [number] from the latest snapshot' },
  option: { type: 'string', description: 'Option text or value' },
 }, ['ref', 'option']),
 fn('browser_press', 'Press a key or a combination in the built-in browser: Enter, Escape, Tab, Backspace, Delete, Space, ArrowDown, PageDown, Home, End, Control+A, Shift+Tab and so on.', {
  key: { type: 'string', description: 'Key name or combination' },
  times: { type: 'integer', description: 'How many times, 1 by default' },
 }, ['key']),
 fn('browser_scroll', 'Scroll the page in the built-in browser down or up by a share of the screen, or bring element ref into view. Returns the new snapshot.', {
  direction: { type: 'string', enum: ['down', 'up'], description: 'down by default' },
  amount: { type: 'number', description: 'How many screens, 0.8 by default' },
  ref: { type: 'integer', description: 'Scroll this element into view instead' },
 }),
 fn('generate_image', 'Generate a picture with the user\'s OpenAI key (gpt-image-1), or edit a reference picture in the project folder; it comes back in the reply. Without an OpenAI key in Settings, say so and stop.', {
  prompt: { type: 'string', description: 'What the picture should show' },
  size: { type: 'string', description: '1024x1024, 1024x1792 or 1792x1024' },
  ref: { type: 'string', description: 'Optional reference picture path in the folder to edit' },
 }),
 fn('browser_screenshot', 'Capture the page in the built-in browser, not the desktop or app frame. Returns an inline preview. To attach the screenshot on a website, pass save_to: it creates a new normal unencrypted PNG file at original resolution and reports its path. Does not change app/page zoom or window size. Choose the viewport, full_page, a visible element ref, or a rectangle.', {
  full_page: { type: 'boolean', description: 'The page from the top, up to four viewport heights; truncated: true when taller. Not with a ref or rectangle' },
  save_to: { type: 'string', minLength: 1, description: 'New .png file path, relative to the project folder or absolute. Existing files are never overwritten' },
  ref: { type: 'integer', description: 'Capture this visible element from the latest snapshot without scrolling it' },
  x: { type: 'number', description: 'Left of a rectangle in visible-page pixels, not desktop pixels; provide all four rectangle values' },
  y: { type: 'number', description: 'Top of a rectangle in visible-page pixels' },
  width: { type: 'number', description: 'Width of the rectangle in page pixels' },
  height: { type: 'number', description: 'Height of the rectangle in page pixels' },
  description: PURPOSE('screenshot file'),
 }),
 fn('browser_upload', 'Select local files in this browser page for an attachment or upload. Pass a file input ref from the latest snapshot, including a hidden input; or omit ref after browser_click opened an attachment file chooser. Files may be transferred to the site immediately on selection. Use only files and destinations authorized by the user. This tool does not press Send: inspect the attachment preview and then use the normal browser controls to finish the user\'s sending task. Do not type a file path into a native dialog or change app zoom.', {
  paths: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'string' }, description: '1 to 10 local file paths, relative to the project folder or absolute; no URLs, folders or internal application data. At most 100 MiB each and 200 MiB total' },
  ref: { type: 'integer', description: 'The file input [number] from the latest snapshot. Omit only for the file chooser opened by your last attachment click' },
  replace: { type: 'boolean', description: 'true replaces files already selected in that input. Omit unless the user wants the current selection replaced' },
  description: PURPOSE('file upload'),
 }, ['paths']),
 fn('browser_read', 'Read the whole text of the page open in the built-in browser, with headings, lists and links, as the user sees it: signed in and after scripts ran. Long pages come in parts, pass start to read further.', {
  start: { type: 'integer', description: 'Character to start from when reading further' },
 }),
 fn('browser_wait', 'Wait in the built-in browser until some text appears on the page, or for a number of seconds, then return the snapshot.', {
  text: { type: 'string', description: 'Text to wait for' },
  seconds: { type: 'number', description: 'How long to wait at most, 15 by default with text' },
 }),
 fn('browser_tabs', 'Tabs of the built-in browser: list them, open a new one (with url to load a page in it), switch to tab n or close it. The other browser tools act on the active tab.', {
  action: { type: 'string', enum: ['list', 'new', 'switch', 'close'] },
  url: { type: 'string', description: 'For new: what to open in it' },
  tab: { type: 'integer', description: 'For switch and close: the tab number from the list' },
 }, ['action']),
 fn('record', 'This chat\'s private record, a short file only this chat can read or write. Other chats never see it, even in the same folder, and it is not a file in the folder: read_file and the shell cannot open it, and write_file must not be used instead of it. What it holds comes in a note from the app. add: put new lines at its end; the app puts this computer\'s date and time before them. edit: replace old_text, copied exactly from the record, with new_text; an empty new_text deletes it. write: replace the whole record with text, already shortened, with anything no longer true taken out; empty text clears it. At most 40000 characters. Use it for the facts of this chat. When the user says to write them down, save them or put them in a file without naming a path, this is the tool; in their notes or notepad is the notepad tool.', {
  action: { type: 'string', enum: ['add', 'edit', 'write'] },
  text: { type: 'string', description: 'For add: the new lines. For write: the whole record as it should stand after this call. In the user\'s language.' },
  old_text: { type: 'string', description: 'For edit: the exact piece of the record to change, long enough to be found in one place only' },
  new_text: { type: 'string', description: 'For edit: what stands instead of old_text, empty to delete it' },
 }, ['action']),
 fn('plan', 'Your plan for a task of several parts. The user sees it at the top of the chat, with the step under way. start: a new plan of 2 to 10 short steps, each a result that can be checked. done: close a step once you have seen it work, with the proof: what showed it, as you saw it. The app refuses a step closed when nothing was done since the last one, or when your last check (tests, a build, a linter) failed. drop: take a step out, with the reason. add: steps found along the way. wait: only the user can move the work on (a sign-in, a payment, a choice that is theirs alone): say what you need, then ask for it in your reply and end it there.', {
  action: { type: 'string', enum: ['start', 'done', 'drop', 'add', 'wait'] },
  steps: { type: 'array', items: { type: 'string' }, description: 'For start and add: the steps in order, each a few words in the user\'s language, like "Menu in two columns"' },
  step: { type: 'integer', description: 'For done and drop: the number of the step, from 1' },
  proof: { type: 'string', description: 'For done: what you saw that shows the step works (the command and what it printed, the page and what it shows, the file read back), one line in the user\'s language' },
  reason: { type: 'string', description: 'For drop and wait: why, one sentence in the user\'s language. For start while the plan has open steps: why the new plan replaces it' },
  after: { type: 'integer', description: 'For add: put the new steps after this step; at the end by default' },
 }, ['action']),
 fn('spawn_agent', 'Start a helper: another agent like you, with your model and your tools (except asking the user, the plan, the notepad, routines, the calendar, memory, the record, pictures in the reply and starting helpers), working at the same time as you in the same folder, with a browser tab of its own. It knows nothing but your message, so the message holds everything it needs: the goal, the files and places, what done looks like and how to check it, what not to touch. It goes on after your turn ends. It ends with a report that comes to you by itself: at your next step, or in a new turn the app starts for you once all your helpers have finished. The user sees your helpers at work and can write to them or stop them. See the instructions on helpers for when to start one.', {
  task_name: { type: 'string', description: 'The part in one to four words of the user\'s language, the name the user sees, e.g. "Меню и цены"' },
  message: { type: 'string', description: 'The whole task for the helper, in the user\'s language: what to do, where, what done looks like, how to check it, which files are its own and which to leave alone' },
 }, ['task_name', 'message']),
 fn('wait_agent', 'Wait until one of your helpers finishes, then get the reports of all that have finished since you were last told, and how the others stand. Use it only when your next step needs a helper\'s result now: reports also come to you by themselves. It also returns when the user writes to you or when the time is up. Prefer long waits: minutes, not seconds.', {
  timeout_seconds: { type: 'integer', description: 'How long to wait at most, in seconds; 600 by default, 1800 at most' },
 }),
 fn('send_message', 'Send a helper more to do or a correction. A helper at work reads it after its current step; one that has finished starts again on it, with its conversation as it was; one that was stopped goes on from where it stopped. Its new report comes to you as the first did.', {
  target: { type: 'string', description: 'The helper\'s task_name' },
  message: { type: 'string', description: 'What to tell it, in the user\'s language' },
 }, ['target', 'message']),
 fn('interrupt_agent', 'Stop a helper whose work is no longer needed or went wrong. What it changed stays, and so does its conversation: send_message sends it on again.', {
  target: { type: 'string', description: 'The helper\'s task_name' },
 }, ['target']),
 fn('list_agents', 'How your helpers stand: at work and on what, done, stopped or failed.', {}),
 fn('memory', 'What you remember about the user across all chats; what it holds comes in a note from the app. save: write a new record, when nothing there is about the same thing. update: write the record with this id anew, so that it says what it said and what is new together, or the new instead of what has changed. forget: remove the record with this id.', {
  action: { type: 'string', enum: ['save', 'update', 'forget'] },
  id: { type: 'string', description: 'For update and forget: the id of the record, like m3' },
  text: { type: 'string', description: 'For save and update: the whole record, one or two plain sentences about the user in their language, clear on their own a year from now' },
 }, ['action']),
 fn('notepad', 'The user\'s notepad beside this chat; what is in it comes in a note from the app. remind: bring a note up when its moment has come. The app shows it to the user as a card in the chat; then ask whether to do it now and wait for their yes. done: tick a note off once the user has agreed and it is done, or once they say it no longer matters. add: write a note down when the user asks you to keep something in mind or to bring it up at a moment of your work together. edit: rewrite a note when the user asks to change it (its words, its points, its language, its look), never a second note in its place; a note done as a whole is ticked off with done, not rewritten. Not for anything tied to a time or a date, repeated, or to be watched while the user is away, even when the user says "remind me": a note never comes up by itself, so that is the calendar, or the routine tool when you have work to do then.', {
  action: { type: 'string', enum: ['remind', 'done', 'add', 'edit'] },
  id: { type: 'string', description: 'For remind, done and edit: the id of the note, like n3' },
  text: { type: 'string', description: 'For add, and for edit the whole note as it should now read: start from the note as the latest note from the app shows it, not from what you wrote before (the user may have changed its words, colours or bold since), and keep its marks on the same words, translated ones too. The note in the user\'s language, laid out as a small page: a short title on the first line, then lines; "## " a subheading, "- " points, "- [ ] " a checklist, "1. " steps, **bold** for what matters most, ==words== in a colour (==green:words==; lilac, pink, orange, green or blue). A short thing stays one line' },
 }, ['action']),
 fn('skill', 'Skills: folders of instructions for kinds of tasks, in the Agent Skills format other agents use too. The ones you can use come in a note from the app. use: load the instructions of a skill by its name, before you start a task that fits it; you get them with the folder of the skill and its other files. add: put in a new skill from a link the user gave or asked for: a GitHub folder or repository, a .zip or .skill file, or a SKILL.md. It is ready in every chat at once.', {
  action: { type: 'string', enum: ['use', 'add'] },
  name: { type: 'string', description: 'For use: the name of the skill, as in the note. For add: which skill, when the link holds several' },
  url: { type: 'string', description: 'For add: the link to the skill' },
 }, ['action']),
 fn('routine', 'Routines: tasks the app gives you by itself, on time, in this chat, for as long as the user wants: every hour, every morning, on Mondays, once at 19:00. The routines of this chat come in a note from the app, each with its id. add: set one up when something is to be done, checked or said at a time or a date, again and again, or while the user is away: also when the user only says "tell me when", or only describes such a need; a reminder of something the user does themselves is the calendar tool. edit: change what one does or when. pause and resume: stop one for a while and start it again. remove: take one away. The answer tells the time on the computer now and when the routine runs next.', {
  action: { type: 'string', enum: ['add', 'edit', 'pause', 'resume', 'remove'] },
  id: { type: 'string', description: 'For edit, pause, resume and remove: the id of the routine, like r1x2y' },
  text: { type: 'string', description: 'For add, and for edit when what it does changes: the task as an instruction to yourself that is whole on its own, in the user\'s language: what to do or check and where, what counts as worth telling, and what to tell the user' },
  when: {
   type: 'object', description: 'For add, and for edit when the time changes: when it runs, in the computer\'s own time',
   properties: {
    kind: { type: 'string', enum: ['once', 'every', 'daily', 'weekly', 'monthly'], description: 'once: one time. every: every so many minutes. daily: every day at a time. weekly: on some days of the week at a time. monthly: on a day of every month at a time' },
    at: { type: 'string', description: 'For once: the local date and time, YYYY-MM-DDTHH:MM' },
    in_minutes: { type: 'integer', description: 'For once, instead of at: how many minutes from now' },
    minutes: { type: 'integer', description: 'For every: how often in minutes, 5 at the least; 60 is every hour, 1440 every day. Runs on the hour and at even steps from it' },
    time: { type: 'string', description: 'For daily, weekly and monthly: the time of day, HH:MM in 24 hours' },
    days: { type: 'array', items: { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] }, description: 'For weekly: the days it runs on. For every: only on these days (all days if left out)' },
    from: { type: 'string', description: 'For every: the hours it runs between, from HH:MM' },
    to: { type: 'string', description: 'For every: until HH:MM, the last run' },
    day: { type: 'integer', description: 'For monthly: the day of the month, 1 to 31 (the last day of a shorter month)' },
   },
   required: ['kind'],
  },
 }, ['action']),
 fn('calendar', 'The user\'s calendar in the app; its coming week comes in a note from the app, each entry with its id. The app reminds the user of an entry with remind set by itself, without you: a reminder of something the user does themselves is an entry here, not a routine. add; move: another day or time; edit; done: tick a task off; remove; find: the entries between two days. Every date goes with its weekday, which the app checks.', {
  action: { type: 'string', enum: ['add', 'edit', 'move', 'done', 'remove', 'find'] },
  id: { type: 'string' },
  title: { type: 'string', description: 'Short, in the user\'s language' },
  kind: { type: 'string', enum: ['event', 'task'], description: 'event: at a time, for a while (a meeting). task: to do by a day or time (call, pay)' },
  date: { type: 'string', description: 'YYYY-MM-DD, local; none for a task with no day' },
  weekday: { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
  time: { type: 'string', description: 'HH:MM local; empty for all day' },
  duration: { type: 'integer', description: 'Minutes' },
  repeat: { type: 'object', description: 'null stops it', properties: { freq: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly'] }, interval: { type: 'integer' }, days: { type: 'array', items: { type: 'string' } }, until: { type: 'string' } } },
  remind: { type: 'integer', description: 'Minutes before; 0 at the time; -1 none' },
  note: { type: 'string' },
  tag: { type: 'string' },
  occurrence: { type: 'string', description: 'A repeating entry: the date of the one time meant; left out, every time' },
  from: { type: 'string', description: 'For find, YYYY-MM-DD' },
  to: { type: 'string' },
 }, ['action']),
 fn('ask_user', 'Ask the user one to four questions, each with ready choices, when their answer decides what you do next and you cannot find it out yourself. The app turns the message field into a card: the user picks a choice with one press or writes an answer in their own words, and you get the answers back as the result of this call. The app adds the line for their own words itself, so never add a choice like "Other". When you have a reason to prefer one choice, put it first and end its label with "(Recommended)", in English exactly so: the app shows it as a mark in the user\'s language. Write everything else in the user\'s language.', {
  questions: {
   type: 'array', minItems: 1, maxItems: 4, description: 'The questions, the one that matters most first. Each is one decision.',
   items: {
    type: 'object',
    properties: {
     question: { type: 'string', description: 'The whole question, short and concrete, ending with a question mark' },
     header: { type: 'string', description: 'What the question is about in one or two words, at most 12 characters, e.g. "Level", "Goal", "Format"' },
     options: {
      type: 'array', minItems: 2, maxItems: 4, description: 'Two to four choices that really differ and lead to different results',
      items: {
       type: 'object',
       properties: {
        label: { type: 'string', description: 'The choice in one to five words' },
        description: { type: 'string', description: 'One short line: what this choice means or what it leads to' },
       },
       required: ['label', 'description'],
      },
     },
     multiSelect: { type: 'boolean', description: 'true when several choices can hold at once; otherwise the user takes one' },
    },
    required: ['question', 'header', 'options'],
   },
  },
 }, ['questions']),
];
  return { MCP_RESOURCE_SCHEMAS, MCP_PROMPT_SCHEMAS, SCHEMAS };
};
})();
