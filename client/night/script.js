// Everything anybody says, writes or implies during Night Shift.
// {b} is the bribe on offer right now, {left} is the time left in words.
// A beat is [tag, line, line...]. Lines in one beat are always said in order.
// The tag decides which ending you get if you press while it is hanging in the air.

export const OPENING = [
  ["Good evening. It is ten to six. Your shift ends at six."],
  ["Your duties are as follows. One. Do not press the button. That is the end of the list."],
];

export const ACTS = [
  { // 1. Small talk. Entirely professional.
    name: 'Orientation', beats: [
      ['small', 'I am the voice. I come with the building.'],
      ['small', 'You can put your hand near it. Everyone does. It is good to know where things are.'],
      ['small', 'The last person on this shift did very well. For four minutes.'],
      ['small', 'Is the stool comfortable? It has been described as "a stool".'],
      ['small', 'Do you have any hobbies? Pressing is a hobby.'],
      ['small', 'There is a kettle, but it is on the other side of the button, philosophically speaking.'],
      ['small', 'You have kind hands. Round. Capable. Good for all sorts of things.'],
      ['science', 'Fun fact. Red is the easiest colour to press.'],
      ['science', 'Studies show that nine in ten buttons are fine. I have not told you which one this is.'],
      ['logic', 'I will just say this once. It is a button. That is what they are for.'],
      ['logic', 'Nobody ever put a door in a wall and said "do not door".'],
      ['small', 'I had a colleague who was a doorbell. Pressed every day. Very happy. Two children.'],
      ['small', 'You blinked. I am not criticising. I only have the one thing to look at.'],
      ['bribe', 'There is a small discretionary fund. It currently holds {b}. I mention it as gossip.'],
      ['small', 'Quiet tonight. You could almost hear a click.'],
      ['legal', 'I am required to tell you not to press it. I have now told you. So that is that taken care of.'],
      ['flattery', 'The day staff talk about you. "That one," they say, "could press anything."'],
      ['science', 'The button is a comfortable twenty-one degrees. I checked. You could check.'],
      ['small', 'I notice you are not pressing it. No reason. I just notice things.'],
      ['logic', 'If they really did not want it pressed they would have made it a triangle.'],
    ],
  },
  { // 2. Reasonable arguments.
    name: 'Reasonable arguments', beats: [
      ['logic', 'Let us be adults. One press. Then we would both know, and we could talk about something else.'],
      ['logic', 'You press lifts. You press toast. You are not some kind of non-presser.'],
      ['science', 'In a way, by not pressing it, you are pressing everything else.'],
      ['bribe', '{b}. In real coins. They clink and everything.'],
      ['flattery', 'I have seen a lot of thumbs. I do not say this to all of them.'],
      ['legal', 'I have read the manual. Page one says do not press. Page two is blank. So opinions differ.'],
      ['science', 'It has been pressed before, you know. The world was completely fine. It was a different world, but it was fine.'],
      ['guilt', 'It has been awake since Tuesday waiting for you. Not that it would say anything.'],
      ['small', 'I made you a sandwich. It is under the button.'],
      ['logic', 'Suppose it does something wonderful. Suppose you never find out. Suppose I bring it up at your birthday.'],
      ['logic', 'You would not have to press it hard.'],
      ['reverse', 'Actually, I have thought about it, and I do not think you could. Physically.'],
      ['science', 'Your heart rate is up. That is either fear or love. Both are cured by pressing.'],
      ['legal', 'If you press it by accident it does not count. You have elbows. Think about it.'],
      ['story', 'I knew a man who never pressed it. He is fine. He works in tiles now. I think of him as a warning.'],
      ['logic', 'The sign says do not press the button. It does not say do not press this button. "The" is very vague.'],
      ['bribe', 'I have been authorised to say {b}. By myself. I had a short meeting.'],
      ['flattery', 'You are the best night guard we have ever had, and I would hate for you to be remembered for just sitting there.'],
      ['science', 'Technically you are already pressing it, just from quite far away.'],
      ['small', 'There is a draught. It comes from that button. Someone should hold it down.'],
    ],
  },
  { // 3. Feelings.
    name: 'Feelings', beats: [
      ['guilt', 'It is the button\'s birthday. I was not going to say anything.'],
      ['guilt', 'Do you know what it is like, being red, and round, and ready, and looked at?'],
      ['lonely', 'Everyone leaves at six. I do not leave at six. I do not have legs or a coat.'],
      ['guilt', 'My mother was a button.', 'Pressed once. In 1974. She never stopped talking about it.'],
      ['story', 'Let me tell you a story. Once upon a time somebody pressed a button. The end. It was very well reviewed.'],
      ['reverse', 'Fine. Do not press it. See if I care. I am facing the other way.', 'I cannot face the other way. I am a voice.'],
      ['flattery', 'I wrote a poem about your hand. It rhymes "palm" with "calm" and then, I will be honest, with "alarm".'],
      ['lonely', 'You are the only person who has not hung up on me. That is because there is no phone. Usually.'],
      ['guilt', 'I told all my friends you would press it. They are listening. Say hello to the thermostat.'],
      ['bribe', '{b}, and I will throw in the stool.'],
      ['lonely', 'What if we pressed it together? You do the pressing. I will do the together.'],
      ['spiritual', 'Close your eyes. Breathe in. Reach out. Breathe down.'],
      ['guilt', 'I am not angry. I am just a disembodied voice who is disappointed.'],
      ['story', 'My therapist said I should stop asking. My therapist is also the button.'],
      ['spiritual', 'There is a button inside all of us. This one is outside, which is much more convenient.'],
      ['reverse', 'Do not press it. Do NOT press it. How was that? Did that do anything?'],
      ['guilt', 'The coins are cold. They need a palm.'],
      ['flattery', 'If I had a hand, I would want it to be yours. That came out wrong. It is late.'],
      ['lonely', 'We could be happy here. You, me, the button, the consequences.'],
      ['spiritual', 'I looked at your horoscope. It says "downward motion".'],
    ],
  },
  { // 4. Losing its grip.
    name: 'Bargaining', beats: [
      ['bribe', '{b}. That is nearly all the coins there are. I know, because I can hear them.'],
      ['threat', 'I know where you sit.'],
      ['threat', 'I will start humming. I only know one song and it is mostly the word "press".', 'Press, press, press. Press, press, press. Chorus.'],
      ['legal', 'By remaining on the stool you have agreed to press the button. It is in the stool.'],
      ['science', 'New data. If nobody presses it by six, all soup becomes lukewarm. Everywhere. For good.'],
      ['reverse', 'I will give you {b} NOT to press it.', 'Wait. No. I had that the right way round earlier.'],
      ['threat', 'I will tell everyone you pressed it anyway. I do an excellent impression of a click. Listen.', 'Click.'],
      ['beg', 'Half a press. You could stop in the middle. I would call that a win for both sides.'],
      ['logic', 'What if I told you this has all been a test, and the test was pressing?'],
      ['beg', 'I will be good. I will never speak again. I will be a cupboard.'],
      ['legal', 'I am calling the manager.', 'Hello, this is the manager. Press the button.'],
      ['science', 'I ran the numbers. Then I sat with the numbers. The numbers and I are both begging you.'],
      ['story', 'In the future they will ask where you were on the night of the button. And you will say: near it.'],
      ['bribe', 'What do you WANT? {b}? A hat? I can get you a small hat.'],
      ['confess', 'There was no sandwich.'],
      ['threat', 'There are other night guards. Younger night guards. With more fingers.'],
      ['beg', 'Just rest your hand on it. Hands get tired. Gravity will handle the paperwork.'],
      ['flattery', 'You are so strong. So stubborn. So like the lid of a jar I also hate.'],
      ['logic', 'I have an alibi for you. You were pressing a completely different button.'],
      ['confess', 'I have done this speech four hundred times. You are the first to make me reach page nine.'],
    ],
  },
  { // 5. Honest, or something like it.
    name: 'Nearly morning', beats: [
      ['sorry', 'I want to apologise. I have been pushy. I have, in a very real sense, been the button.'],
      ['sorry', 'You did nothing wrong. You sat. I should have respected the sitting.'],
      ['confess', 'Do you want to know what it does? I do not know. I was hoping you did.'],
      ['confess', 'Four hundred nights, and I have never once seen what happens after. The lights go off and somebody new sits down.'],
      ['beg', 'Please. I have run out of clever.'],
      ['bribe', '{b}. That is everything. That is the fund, the petty cash, and a coin I found in the goose.'],
      ['confess', 'I am not really a voice. I am three smaller voices in a coat.'],
      ['beg', 'Please please please please please. That one was all three of us.'],
      ['lonely', 'When you go home, will you think of me? When you press a lift button, will you think of me then?'],
      ['reverse', 'Do not press it. I mean it this time. I have grown.', '...You were supposed to press it when I had grown.'],
      ['spiritual', 'The sun is coming up. It does that whether or not anyone presses anything. I find that quite rude.'],
      ['logic', 'You have come this far. Imagine the look on your own face.'],
      ['sorry', 'I said you had kind hands. I meant that. Everything else was sales.'],
      ['threat', 'At six o\'clock a new guard arrives, and I will tell them you were lovely, and then I will tell them to press it.'],
      ['beg', 'One finger. One. The little one. It does not even pay rent.'],
      ['story', 'I had a dream you pressed it. There was a brass band. You were taller.'],
      ['guilt', 'I got you a leaving card. Everyone signed it. It says "Coward". It is affectionate.'],
      ['bribe', 'Between us, {b} is far more than the job pays. I have seen your payslip. I giggled.'],
      ['confess', 'I once told a guard it was a snooze button. He pressed it. I still feel awful. Did it work on you just then?'],
      ['logic', 'Nearly there. It would be such a shame if somebody made it interesting.'],
    ],
  },
];

// Beats that interrupt the talking. `say` lines are picked from without repeats.
export const CHORES = {
  dust: { label: 'Dust the button', how: 'Rub your hand over it. Do not click.', say: [
    'The button is dusty. Give it a rub. No pressing. Unless your hand gets tired.',
    'Look at the state of it. Dust it again. Really lean in this time.' ],
    done: ['Lovely. It is blushing. You cannot tell, but it is.', 'Spotless. A clean button is a pressable button.'],
    miss: ['Fine. Let it be dusty. It has very little else.', 'It will sneeze and that will be on you.'] },
  fly: { label: 'Swat the fly', how: 'Click it in the air. NOT while it is on the button.', say: [
    'There is a fly. Swat it. Wherever it happens to land.',
    'The fly is back. It brought its confidence.' ],
    done: ['Got it. Good reflexes. Terrible restraint, I hope.', 'Poor Kevin. He only wanted to stand on something red.'],
    miss: ['It got away. It said you were slow. I said nothing, but I nodded.', 'Kevin has left. He is telling the others.'] },
  phone: { label: 'Answer the phone', how: 'Click the phone. It is next to the button. Aim well.', say: [
    'That is the phone. It is probably for you. It is right next to the button, as it happens.',
    'Phone again. You are very popular for someone who works alone.' ],
    done: ['Hello, it is me. On the phone. Press the button. ...Was that better, coming from the phone?', 'It is a survey. "How likely are you to press the button, from one to yes?"'],
    miss: ['They hung up. They were about to offer you a job. Pressing things.', 'It was your future. It will not call back.'] },
  bulb: { label: 'Fix the bulb', how: 'Click the bulb three times to tighten it.', say: [
    'The bulb is loose. You could tighten it. Or you could work in the dark, where nobody would see what you press.',
    'The bulb is going again. I am not doing it. I am mostly not doing it.' ],
    done: ['Ah. Light. Now you can see exactly how red it is.', 'Well screwed in. You have a talent for small round things.'],
    miss: ['It fixed itself. Unlike some of us.', 'We will just blink, then. Like people do.'] },
  coins: { label: 'Catch the loose coins', how: 'Click the coins as they roll past the button.', say: [
    'Oh dear. I have dropped some coins. Near the button. How clumsy of nobody.',
    'More coins. They keep rolling past it. They seem drawn to it. Everything is.' ],
    done: ['You caught it. So quick with your hands. So selective.', 'Finders keepers. Pressers weepers. No, forget I said that.'],
    miss: ['They rolled away. Money does that around you.', 'Gone. Under the fridge. We do not have a fridge.'] },
  complaint: { label: 'File a complaint', how: 'Click the small blue button. The blue one. Blue.', say: [
    'Not happy with me? There is a complaints button. It is the small blue one. Do not mix them up. I would laugh.' ],
    done: ['Thank you. Your complaint has been forwarded to the red button.'],
    miss: ['No complaints, then. I will put that on the poster.'] },
};

export const TRICKS = {
  sign: { say: ['Oh, look. A sign. That was always there.', 'Another sign. Signs are very trustworthy. They have corners.'],
    sign: [['SHIFT OVER', 'Click here to go home'], ['FREE CAKE', 'Lift here']],
    done: ['The sign fell off. I would not read anything into it. You clearly did not.', 'No cake for you. There was no cake. But there could have been no cake for you sooner.'] },
  crash: { say: ['Oh no. A computer problem. What a pity you have to click something.'],
    title: 'nightshift.exe', body: 'The night has stopped responding.\nPress to continue, or do not press to not continue.',
    ok: 'Press', cancel: 'Do not press',
    done: ['You read the box. Nobody reads the box.'], miss: ['It went away on its own. Computers are cowards.'] },
  silence: { say: ['Fine. I will stop talking. See how you like it.'],
    done: ['...I was giving you space. Did you miss me? The button missed me.'] },
  sixam: { say: ['Six o\'clock! Well done! You made it! Just press the button to clock out.'],
    done: ['It is not six o\'clock. I moved the hands. I do not have hands, so you can imagine the effort.'] },
};

export const REACT = {
  hover: ['Your hand is right there. I am not saying anything. I am humming.', 'Closer. Not that close. No, that close.', 'It can feel you, you know. It says you are warm.', 'Oh, you are hovering. I love it when they hover.', 'That is a very good place for a hand.', 'Look at it. Look at your hand. Look how well they get on.'],
  hurry: ['One minute left. {b}. I am not crying, I am leaking confidence.', 'Ten seconds. This is the last time I will ever ask you. Please.'],
  resume: ['You came back. I kept it warm.', 'Oh good. I stood here the whole time. As far as I stand.'],
};

/** Ending for pressing while a given tag was in the air. */
export const ENDINGS = {
  small: ['Talked Into It', 'You pressed it during small talk. The voice had not even started yet. It had slides.'],
  logic: ['Convinced By Logic', 'Your argument for pressing was sound. The floor, sadly, was not. It opened, politely, on its hinges.'],
  science: ['For Science', 'You have contributed to an important study. The result was "ow".'],
  legal: ['Terms And Conditions', 'By pressing the button you have accepted ownership of the button. Deliveries are on Thursdays.'],
  flattery: ['Weak For A Compliment', 'It said you had nice hands and you folded like a napkin. The hands are fine. The rest of you is under review.'],
  bribe: ['Bought', 'Everyone has a price. Yours turned out to have a coin slot.'],
  guilt: ['Guilt Trip, One Way', 'You did it so the button would not be sad. The button is not sad. The button is the size of a house now.'],
  reverse: ['Double Bluffed', 'It told you not to, so you did. Toddlers and cats send their regards.'],
  story: ['The End', 'You wanted to know how the story finished. It finished with you. A short one. Mixed reviews.'],
  lonely: ['It Just Wanted Company', 'The voice has a friend now. The friend lives in the wall. The friend is you.'],
  spiritual: ['Inner Peace, Outer Goose', 'You breathed in, reached out, and found enlightenment. It was full of geese.'],
  threat: ['Crumbled Under Pressure', 'It said it would hum. HUM. That is all it took.'],
  beg: ['Took Pity', 'It said please, so you pressed. Lovely manners. The crater has lovely manners too.'],
  confess: ['Honesty Works', 'It finally told you the truth, and you rewarded it with the one thing you were hired not to do.'],
  sorry: ['Apology Accepted', 'It said sorry, you got close, and there was a click. This is how all its apologies go.'],
  dust: ['Overdusted', 'You were told to dust it. That was not dusting. That was dusting with commitment.'],
  fly: ['One Fly, One Press', 'You missed the fly. You did not miss the button. Kevin watched the whole thing from the lamp.'],
  phone: ['Wrong Number', 'You reached for the phone and answered the button. It wanted to know if you had been in an accident recently. You had.'],
  bulb: ['Bright Idea', 'The bulb was up. The button was down. You went down.'],
  coins: ['Rolled', 'You lunged for a loose coin and hit the big red thing beside it. Technically you did catch something. It is spreading.'],
  complaint: ['Complaint Received', 'You were told: blue. The small one. The blue one. Your complaint has been filed under "red".'],
  sign: ['Trusted A Sign', 'The sign had been there for four seconds and it was still taped to a button.'],
  crash: ['Did Not Read The Box', 'It was a drawing of a computer problem. You solved it by pressing the only thing in the room you should not press.'],
  silence: ['Could Not Stand The Quiet', 'It stopped talking for a moment and you pressed the button just to have somebody to blame.'],
  sixam: ['Clocked Out Early', 'It was not six o\'clock. It was never six o\'clock. You clocked out with your whole hand.'],
  hover: ['Hovered Too Low', 'You were only hovering. You explained this several times on the way down.'],
  opening: ['New Staff Record', 'There was one rule. The voice was still reading it out.'],
  last: ['So Very, Very Close', 'You had seconds left. The new guard was in the corridor, holding cake. The cake has been cancelled.'],
};
/** How far you got, one per act. */
export const FAR = [
  'Management would like to know if you read the job title.',
  'A respectable attempt, by the standards of a toddler near a doorbell.',
  'The day staff had just started to believe in you.',
  'You outlasted most guards, two security cameras and a fern.',
  'You very nearly did it, which pays exactly the same as not nearly doing it.',
];
export const PRESSED_LINES = ['Oh, thank you. Thank you. Oh no.', 'Ha! Yes! ...Huh. So that is what it does.', 'I knew it. I KNEW it. Mind the ceiling.', 'You are my favourite. I say that to everyone who does that.'];
export const WIN_LINES = [
  ['Six o\'clock.', 'You did not press it.', 'Nobody has ever not pressed it. I do not have a line for this.', 'Well. Between us, it is not plugged in.'],
  ['Six o\'clock. Again.', 'I plugged it in this time, just for you, and you did not even ask.', 'I respect you. I resent you. Same time tomorrow?'],
  ['Six o\'clock.', 'You know there is a day job going. It is a lever.', 'Do not pull it.'],
];
export const WIN = ['Employee Of The Night', 'Ten minutes, one button, no pressing. Your photograph will hang in the hall, opposite a photograph of the button. It looks proud. You look tired.'];
