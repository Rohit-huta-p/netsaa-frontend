// What the sheet asks for each sign-up answer: its short name, the question and the hint.
export const QUESTIONS = {
    email:    ['EMAIL', "What's your email?", 'Use an email you check regularly.'],
    password: ['PASSWORD', 'Choose a password', 'At least 8 characters.'],
    fullName: ['FULL NAME', "What's your name?", 'Legal name — not shown publicly.'],
    stageName: ['STAGE NAME', 'Got a stage name?', 'Optional. You can change it in Settings any time.'],
    phone:    ['PHONE NUMBER', 'Your phone number?', 'Optional. For booking confirmations — not shown publicly.'],
    dob:      ['DATE OF BIRTH', 'When were you born?', 'Private & encrypted — used only for age verification.'],
    artistType: ['ARTIST TYPE', 'What do you do?', 'Hirers filter by type.'],
    skills:   ['SKILLS', 'Pick your specialties', 'Pick at least one.'],
    bio:      ['BIO', 'Say a little about yourself', 'Optional. Two sentences work well.'],
    organizationName: ['COMPANY NAME', "What's your company called?", 'Shown on your profile.'],
    organizerType:    ['WHAT KIND?', 'What kind of company?', 'Pick the closest one.'],
    city:     ['CITY', 'Which city are you in?', 'Where your company is based.'],
    orgBio:   ['BIO', 'Tell people about your company', 'Optional.'],
    services: ['SPECIALTIES', 'Your specialties', 'Optional. What your company works with.'],
    website:  ['WEBSITE', 'Got a website?', 'Optional.'],
    years:    ['YEARS ACTIVE', 'Years active?', 'Optional. How many years has the company been active?'],
    team:     ['TEAM SIZE', 'How big is your team?', 'Optional. Full-time + regular freelancers you work with.'],
    instagram: ['INSTAGRAM', 'Your Instagram?', 'Optional.'],
} as const;

export type QuestionName = keyof typeof QUESTIONS;

export const question = (name: QuestionName) => {
    const [label, title, hint] = QUESTIONS[name];
    return { name, label, title, hint };
};
