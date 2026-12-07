/**
 * What's new, for teachers: the Help tab's "Latest release notes". Newest
 * first, one entry per day something a teacher can see changed, in plain
 * language (no PR numbers, no internal names). Add a line here in the same PR
 * as the change; the test keeps the list in order.
 */

export type ReleaseNote = { date: string; changes: string[] };

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    date: "2026-12-07",
    changes: [
      "A department can now choose to stop AI when its budget is spent. If that happens to your course, a notice on every page says so and whom to ask; students see that the chat can't reply right now, and the message doesn't count against them. If the DALAA team pauses your department, you'll see that too, with the reason. Budgets that only warn still only warn.",
      "Setup → AI and usage now only shows things: what your course's AI cost, your department's budget and who manages it. If you manage the department, \"Open admin portal\" opens it in a new tab, where budgets and AI models are changed. The daily message limit per student moved to Setup → Activity defaults.",
      "DALAA no longer asks how to pay for AI the first time you open it from Canvas, and DALAA preferences no longer has a weekly limit or a DALAA credit balance: your course's AI is paid from its department's budget, and you'll only hear about it if that budget runs low.",
    ],
  },
  {
    date: "2026-12-04",
    changes: [
      "If your department (or the DALAA team) sets an AI budget for your course, you'll see a notice when it's near or over, saying whom to ask. AI keeps working either way, and you don't have anything to set up.",
      "Help → Kinds of activities now gives an example of every kind of Study Chat, with \"Create a chat like this\" under each: it starts a new chat in this course with that kind already picked.",
      "Two kinds of Study Chat now go by one name everywhere: \"Teach it back\" (was \"Explain / teach back\") and \"Socratic questions\" (was \"Question\" or \"Socratic\"). Nothing about how they work changed.",
      "Study Chat step 2 now asks \"What will students do in this chat?\" and the box starts \"In this chat, students will…\", since a chat is something students do. Students see it as \"In this chat, you'll…\". Goals you already wrote stay as they are.",
      "When DALAA drafts a chat's Situation, it now writes it about the AI (\"The AI is a curious beginner…\") instead of \"You are…\", so it doesn't read as if it's about you. Students never see the Situation.",
      "Paying for AI with your own OpenRouter key is now an option the DALAA team turns on when you need it. If you already use your own key, nothing changes. Otherwise DALAA preferences just shows your DALAA credit: there's nothing to set up.",
    ],
  },
  {
    date: "2026-12-03",
    changes: [
      "There's no Class list to sync any more. Your class list comes from Canvas on its own: DALAA refreshes it when you open DALAA from your course, at most once a day. Results shows when it last matched Canvas, with \"Refresh from Canvas\" if you've just added students. Students never needed it to get in; it's what lets Results show who hasn't started and who left the course.",
    ],
  },
  {
    date: "2026-12-02",
    changes: [
      "Setup → Activity defaults: choose what every new Study Chat in the course starts with: about how long it runs, a time limit, whether students can finish early, how they answer, whether they see their progress, how much the AI helps and how strictly it grades. Chats you already made don't change, and you can still change any of it on each chat. Step 2 of a new chat says which defaults it starts with.",
      "The Setup tab now has a row of sections: Getting started (the checklist), Class list, AI and usage (this course's costs and the daily message limit), Activity defaults, and DALAA preferences (how you pay for AI, your weekly limit, Canvas and your account, for all your courses). DALAA preferences works inside Canvas too, where the Settings page can't be reached.",
      "The first time you open DALAA from a course menu, it asks how to pay for AI: DALAA credits or your own OpenRouter key. \"Decide later\" skips it (your courses use DALAA credits meanwhile), and the Setup checklist has \"Choose how to pay for AI\" until you do.",
      "You can now pay for your courses' AI with your own OpenRouter key instead of DALAA credits: Setup → AI and costs → \"My own OpenRouter key\". DALAA checks the key with OpenRouter, keeps it encrypted and shows only its last 4 characters. With your own key you can also pick the chat and grading models. If OpenRouter ever refuses your key, your students' AI keeps working on DALAA credit and you're told what to fix.",
      "Each student can now send up to 150 Study Chat messages a day in a course, so one student (or a stuck page) can't run up the course's AI costs. Change the number on Setup → AI and costs. A student who reaches it is told they can send more tomorrow; replies that failed don't count.",
      "Setup has a new \"AI and costs\" page: your DALAA credit, what this course's AI cost by day and by what it was for, and which students sent the most messages this week. You can set a weekly spending limit for all your courses; reaching it, or running out of credit, only warns you, and your students' AI keeps working. A co-teacher can choose to pay for a course's AI themselves.",
    ],
  },
  {
    date: "2026-12-01",
    changes: [
      "Editing a material's text now has \"Show in preview\" above the text box: it scrolls \"How students read it\" to the part your cursor is in and outlines it for a moment, so you can check how that part looks in a long text.",
      "Insights now writes in everyday words and short sentences, both the class summary and its answers to your questions. It keeps terms from your own material and names ideas the way your students did, instead of words like \"mechanism\".",
      "The Help tab now lists every kind of activity, before you create one: each tool (including those coming soon) and, for Study Chat, each kind and style with what students do in it. \"What kinds are there?\" beside + Activity on the Activities tab opens it.",
      "Each kind of Study Chat now says plainly what students do in it, on the \"How will students work with the AI?\" step and on the student's \"How it works\": for example \"Teach it back: explain the idea to a curious beginner who keeps asking 'why?'\" and \"Solve a new problem: use the idea on a situation the reading doesn't cover\". \"Defend their work\" is no longer a kind of Study Chat; it's coming as its own tool, \"Defend Your Work\", listed under + Activity. Defend chats you already have keep working as before.",
      "The Activities list now names each activity by its kind alone, with its icon (\"Apply\", \"Argue\", \"Explain / teach back\"), instead of repeating words like \"Study Chat · Apply · Apply\". The style you picked (Debate, Pitch, Case chat…) still shows on the activity itself.",
      "A Study Chat reply can no longer leave a student looking at the typing dots forever. If the AI doesn't answer in time, DALAA tries once more on its own; if it still doesn't, the student sees \"Send again\", and the failed try doesn't count against their messages.",
      "Inside Canvas, a student's assignment page no longer shows DALAA's own \"Your assignments\" and \"Back to Canvas\" links; Canvas's menus do the navigating, and \"Back to Canvas\" no longer opens Canvas inside itself. The \"Study Chat\" entry in the course menu is now for teachers only; students open activities from their assignments. And pressing Back after switching to Student View now lands on the student's view instead of \"page not found\".",
      "A practice run with an AI student no longer waits on an AI that stops answering: it gives up after a set time and one more try. When it stops early, it keeps the conversation so far on screen and says which side didn't answer (the AI playing the student, or your chat's character) and that it didn't run out of messages. A run that reaches the chat's message limit says so and is graded as usual.",
      "The Feedback panel's picture of the page now works on a page that was open before DALAA was updated. If it still can't take one, it says so and asks you to reload the page to include a picture, instead of quietly saying \"No picture\"; your report can still be sent without one.",
    ],
  },
  {
    date: "2026-11-30",
    changes: [
      "DALAA now works only through Canvas. Add a course by opening DALAA from it in Canvas (Study Chat in the course menu); students open activities from their Canvas assignments. Setting up a course by hand, practice Canvas, pasting a Canvas token and signing in with a password are gone. To pick Canvas pages and files as materials, or to use Assign, click Connect with Canvas once.",
    ],
  },
  {
    date: "2026-11-28",
    changes: [
      "Insights is simpler. It opens on a list of your assignments; \"Get insights\" on a row reads its finished conversations and opens what it found. Each assignment is now a dashboard: the key numbers across the top (how many finished, the average, how long it typically took, how many messages, and what most students got stuck on), then panels side by side for where students got stuck, how the chats ended, strong ideas to share, what students asked, questions to raise in class, and the charts.",
      "A student's grade in the Gradebook now opens wider, and you can drag its left edge to make it wider or narrower; it remembers your width. What you edit comes first (a dispute to answer, then the score and why you changed it), with where it stands in Canvas beside it. How the AI graded it (one line per part, click one for the reasons), what the student was told, and the conversation fold below. Esc closes it.",
      "In the Gradebook, a disputed grade now shows a red \"Disputed\" mark on a tinted square, in place of \"In Canvas\" or \"Not sent\", until you answer it. The assignment's column says how many are disputed, and pressing the \"disputed\" (or \"not in Canvas\") button at the top now shows only the students and assignments that have one, so none hides off to the side.",
    ],
  },
  {
    date: "2026-11-27",
    changes: [
      "In the Gradebook, Next and Previous student now open each student with their own score and an empty note, instead of the score you just typed for the last one. The yellow Feedback tab stays visible while a student's grade is open.",
      "On a Study Chat's Chat options, the \"About how long?\" length you pick now shows as chosen, and stays chosen when you come back. Picking one sets \"Most student messages\" just below it.",
      "A file you upload or pick from Canvas is now named without its .pdf or .docx and with spaces for underscores: \"Harbor_bikes-case.pdf\" becomes \"Harbor bikes case\". Uploading, you can type a title instead. Materials you already added keep their names; rename one with Edit on its page.",
      "Leaving an activity (‹ Activities, or Save and finish later) now takes you back to the list it's in, Assigned or Not assigned, instead of always to Assigned.",
      "Opening an activity from \"From my other courses\" now says which course it's in, with a link back to the course you came from. ‹ Activities and Save and finish later there take you back too, even after saving a setup step.",
      "In \"From my other courses\", an activity you already copied into this course now says \"Copied\" with the date, and its button reads \"Copy again\".",
      "Every setup step of an activity now has \"Delete activity\" at the top right. Deleting an activity (there or from its row) now says what it touches: how many students started and finished it, whether it's in Canvas Assignments (DALAA doesn't delete it there, so delete it in Canvas too), and that its materials stay in Materials.",
      "On the Activities tab, each Study Chat now shows what kind it is, with the same picture as when you set it up: \"Study Chat · Argue · Debate\", \"Study Chat · Explain / teach back\" and so on.",
      "The Setup tab now explains AI-only notes with an example (so does Materials), its \"Publish it to students\" step links to your Not assigned activities instead of the same place as \"Create an activity\", and it says how to put an activity in a Canvas module.",
      "In \"Try it as a student\", the sample student now says goodbye and stops once the chat wraps up, instead of sending messages until time runs out.",
      "On the Help tab, \"I think this is fixed\" next to one of your open feedback reports tells us it looks fixed to you; it shows \"Fixed? Waiting for an admin to confirm\" until we check and close it. A feedback report opened from the Help tab now has ‹ Back to feedback, which returns to the list you were looking at.",
      "In the Gradebook, click an assignment's title to see only its grades; \"Show all assignments\" brings the rest back. The page remembers your choice when you reload it.",
      "After Send to Canvas, a grade Canvas didn't take now names the student. When it's an old Canvas Student View test student, it says so: Canvas replaced that test student, real students aren't affected, and nothing needs fixing. Students not graded yet never hold back the others; each graded student is sent on their own.",
      "On an activity's Materials step, what it uses is now listed first, and each material has a View link that opens it in a new tab.",
      "On the Activities tab, the reminders to finish setting up each draft are now one line on Assigned: \"2 activities aren't finished. See them ›\" opens Not assigned. ✕ hides it until you start another draft; \"Remind me tomorrow\" hides it for a day.",
    ],
  },
  {
    date: "2026-11-23",
    changes: [
      "When Canvas turns down grades you send, Results now says so in a yellow warning, with why and what to do, instead of a quiet note.",
      "The Gradebook and Students tab no longer show the long code Canvas gives its test students in place of a login ID.",
    ],
  },
  {
    date: "2026-11-22",
    changes: [
      "After you upload a file, paste text or add a web page, it opens so you can check it: the whole text, or a PDF's pages, as students will see it. Edit it side by side with a preview, then \"Looks good\" takes you back where you were.",
      "Readings now show their Markdown as formatting: \"# Title\" is a heading, \"- item\" a list, **bold** is bold, for students and in the preview.",
      "Editing a Study Chat now opens steps 1 and 2 too: change its materials, or its kind and learning goal, from the step list or with Back. What you wrote on the later steps stays.",
      "On step 2 of a new Study Chat, the learning goal box starts empty: write your own, press Draft for DALAA's, or press Tweak and say what to change.",
      "A new Study Chat now starts with \"Show students their progress\" on and students answering by typing or speaking, their choice. Change either on Chat options.",
      "The \"You're still setting up …\" reminder on Activities has a ✕ to dismiss it and \"Remind me tomorrow\".",
      "Results now has one Gradebook, like Canvas's: students down, assignments across. Under each grade it says whether it's in Canvas (✓ In Canvas, Not sent, or Changed, not sent) and if it's disputed. Each column has Send to Canvas. Click a grade to read the chat, change the score or answer a dispute right beside the grid. Disputes no longer have their own view.",
      "When you change a student's score, you can say why: the student sees it with their grade. \"Polish with AI\" tidies your wording, and Undo puts your words back. A student's chat page now has Previous and Next, and on a wide screen the grade stays beside the conversation.",
      "Results → Grades lists your assignments, the latest submissions first, each with how many are graded, being graded and disputed. Open one to see just its students, with Send grades to Canvas there. The Results link on an activity goes straight to its grades.",
      "Search for an assignment on Grades and Insights. Score boxes move by half a point. The Insights score chart now splits low scores into Under 40%, 40s and 50s.",
      "Open any material from Materials to read it the way students do (a PDF as its pages) and to edit its name and text, with a preview beside it. The list shows when each was last edited.",
      "Insights now says when it leaves out test chats from Canvas Student View (\"1 test chat … isn't counted here\"), with a link to Grades, where they still show.",
      "Help now lists the feedback you've sent, under Open and Done, with where each one stands. When one is fixed, it's crossed off.",
      "When you mark up the picture in Feedback, you can draw in red, blue or green, so your note can point at \"the blue box\".",
      "Feedback asks how soon it needs fixing: Urgent, Soon or Can wait. Your feedback in Help shows it, and filters by tab (Activities, Materials, Results, Setup, Help, Other), then by section, type and priority.",
    ],
  },
  {
    date: "2026-11-20",
    changes: [
      "Fixed: in the student chat, a new reply could sit behind the message box at the bottom of the screen, so it looked like nothing came back. The chat now scrolls so the whole reply shows above the box.",
      "You can delete a material or an activity with the trash button on its row. A box asks you to confirm first. A material that a published activity uses can't be deleted until you take it out of that activity. If students have started an activity, you tick a box to delete their chats and grades too. Deleting doesn't change Canvas: remove an assigned activity there as well.",
    ],
  },
  {
    date: "2026-11-18",
    changes: [
      "Release notes fold by day: the newest day is open, and each earlier day opens with a click.",
      "Feedback is now a yellow tab on the right edge of the screen, halfway down, so it no longer covers Next or Send at the bottom.",
      "The \"DALAA wizard\" box on the right of the new-activity steps is gone, so each step has more room. Its tip is now a short line under the step's title; use Draft or Tweak on any box to have DALAA write it.",
    ],
  },
  {
    date: "2026-11-17",
    changes: [
      "Students can speak instead of type: on Chat options, \"How students answer\" is Typing, Speaking or Their choice. Speaking puts what the student said into their message box to check before sending.",
      "Fixed: on Insights, \"Weakest\" marked only the first of several criteria with the same low average, even when every criterion scored the same. Now every tied criterion is marked, and none is when they're all level.",
      "Fixed: when a chat's time limit ran out, students saw \"time's up\" but their chat wasn't handed in. It now ends and is graded right away.",
      "The practice run with an AI student shows the conversation as it happens, then \"Grading it…\", then the grade, instead of a spinner. It stops after 3 minutes of chatting so it always finishes, and if it's cut off you keep what it said so far.",
      "Fixed: after a practice run that didn't finish, another couldn't start for 10 minutes.",
      "A draft reopens on the step you were last on. If you step away mid-setup, the Activities tab shows \"You're still setting up …\" with a link back.",
      "Insights is redesigned: pick an assignment to see how the class did at a glance (how many finished, the average, the weakest criterion, the point most students missed) with charts of the scores, the rubric and the key points. \"Analyze conversations\" now leads with a one-sentence summary and the three biggest takeaways, and takes seconds instead of minutes.",
      "On an assignment's Insights you can ask questions about the class (\"What should I reteach?\", \"Who struggled most, and why?\") and get an answer from the students' conversations, with a link to each student it mentions.",
      "The + Materials menu no longer lists \"Link a Canvas Page\" and \"Link a Canvas File\": those are already in the Materials list, and the menu now just says so.",
      "Fixed: a PDF's text could read as a long line, then one or two words, then a long line, for students. Lines are now rejoined into paragraphs when the PDF is added. A PDF added before this keeps its old line breaks; remove it and add it again to fix it.",
      "The student chat looks like the chat apps students know: a slim header with who they're talking to and how many messages are left, the character's messages beside its initials, their own in bubbles on the right, dots while the reply comes, and one message box with the microphone and a send arrow inside it.",
      "Students see their progress beside the chat, so the conversation comes first: messages left, time left and key points made, each with a bar, plus the minimum and their position. On a phone it's one slim line above the chat. It turns red near the end.",
      "Students now see a PDF reading as its pages, the way you made it (layout, headings, pictures), with \"Show as text\" and \"Open the PDF\" above it. This works for PDFs uploaded or picked from Canvas from today on; one added earlier shows as text until you remove it and add it again.",
      "Fixed: a Canvas course with no term showed its term name in Arabic. It now says \"Default Term\", as Canvas does.",
    ],
  },
  {
    date: "2026-11-16",
    changes: [
      "Creating a Study Chat no longer writes everything for you. After step 2 the AI's role and the grading open empty: write them yourself, or click \"Draft this page with DALAA\". If you've written some boxes, DALAA fills in only the empty ones and keeps to what you wrote.",
      "Every box has its own DALAA button: Draft writes an empty box, and Tweak rewrites a filled one, with room to say what to change (\"shorter\", \"use alien jargon\").",
      "\"About how long?\" moved from step 2 to Chat options, where it sets the message limit.",
      "Review and assign lists anything still empty before you can try or assign the chat.",
    ],
  },
  {
    date: "2026-11-14",
    changes: [
      "Fixed: on step 2, \"Draft the chat\" could stay greyed out after you switched kinds of activity. Goals for other kinds are now written faster, and if one can't be written you can type your own.",
    ],
  },
  {
    date: "2026-11-13",
    changes: [
      "Creating a Study Chat is now six questions. Step 2 suggests the goal and the kind of activity together, based on your reading, from seven clear kinds (Explain, Apply, Argue, Question, Practice a conversation, Connect, Defend their work).",
      "Grading now holds the key points to listen for and how the chat is scored, each with a line on what it does. After the draft, \"Skip to review\" goes straight to the end.",
      "Drafted scenarios are shorter.",
      "Step 2 starts with how students will work with the AI: every kind of activity is shown, each saying what students do and who the AI is. The learning goal comes next and is rewritten for the kind you pick, unless you've written your own.",
      "Chat options has \"Fewest student messages\": students must send at least that many before answering the question or Finish can end the chat, and they see when they've reached it.",
      "In the new-activity wizard, \"Save as draft\" is now \"Save and finish later\" at the top right of each step, away from Next. It saves and takes you back to your activities. Back is on the left and Next on the right.",
      "Chat options explain themselves: \"Students bring their own work\" and \"Show students their progress\" each have a line saying what they do, and \"Question to answer\" is now \"Question that ends the chat\", with a note on how it works.",
      "In the new-activity wizard, click any step in the list on the left to go straight to it. From Scenario onward it saves your changes first (Back does too), and tells you if something still needs filling in.",
      "If saving fails because Student View signed you in as Canvas's Test Student, DALAA now says so and how to sign back in as yourself.",
      "Picking materials for a new activity: search by title or show one kind (Canvas Pages, Uploaded, …), see how many you've ticked, and Next stays at the bottom of the screen instead of below the whole list.",
      "\"About how long?\" now offers 2–5 and 5–10 minutes for very short chats.",
      "The picture sent with feedback shows what you picked in dropdowns, not the default.",
      "The chat's opening message is now on the Scenario step, right under the situation, so you can see and change the first thing students read.",
      "A chat no longer gets stuck on \"Waiting for the reply\": if a reply doesn't finish, students can send again.",
      "\"Try it yourself\" now points to Canvas Assignments, where Student View starts.",
      "A Study Chat is now three short steps for students: Your task (goal, how it works, how it's graded), Read, then Chat. A bar shows where they are, and they can go back to the reading mid-chat without losing anything.",
      "Above the chat, students see how many messages they have left before it ends and, with progress turned on, the key points they've made.",
    ],
  },
  {
    date: "2026-11-12",
    changes: [
      "Class prep brief on Insights: the AI reads every finished conversation and tells you what the class found confusing, what it did well, the questions it asked, and questions to raise in class.",
      "Insights shows which positions the class took and which points it raised, with what students said (names hidden until you click Show names), and the class average on each rubric criterion.",
      "Results has three views: Insights, Grades and Disputes. Click a student's name to read their whole conversation and grade.",
      "Disputes get their own list, oldest first, with your reply and the score in one step.",
      "Search box on the Activities and Materials tabs: type part of a title to filter the list.",
      "New Help tab: give feedback and see what's new.",
      "The DALAA tab is now called Setup.",
      "+ Activity opens a menu of activity types, and copying one from another course is in the same menu.",
      "Switch courses from the course name at the top of the page.",
      "Try an activity as a student two ways: an AI practice run, or yourself in Canvas Student View.",
      "A practice run with a struggling student no longer stops partway through.",
    ],
  },
  {
    date: "2026-11-11",
    changes: [
      "A Results tab for reviewing scores and sending them to Canvas.",
      "Study Chat appears in Canvas's Submission Type list when you create an assignment.",
    ],
  },
  {
    date: "2026-11-09",
    changes: [
      "A new activity wizard: start from your materials, and the AI suggests the goal and the kind of activity.",
      "Edit on every activity opens it in the wizard.",
      "An activity can use several materials.",
      "The Activities tab shows Assigned, Not assigned and Other courses, and copies activities between courses.",
      "Materials: add Word and PowerPoint files and web pages; your Canvas Pages and Files are listed for you.",
      "DALAA looks like Canvas, for you and for students.",
    ],
  },
  {
    date: "2026-11-04",
    changes: ["Students land on their grade when it arrives.", "Chat replies keep their formatting."],
  },
];

/** "November 12, 2026" for a YYYY-MM-DD date, without the reader's time zone moving it a day. */
export function noteDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}
