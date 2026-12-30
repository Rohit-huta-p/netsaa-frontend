/** Guided sign-up: the real sign-up screen, with the switch on and off. */
import React from 'react';
import { Keyboard, Platform, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import RegisterScreen from '../../../../../app/(auth)/register';

let mockGuided = true;
// defineProperty, not a getter in the literal: the spread would read it once, too early.
jest.mock('@/lib/constants', () => Object.defineProperty(
    { ...jest.requireActual('@/lib/constants') }, 'GUIDED_SIGNUP_ENABLED', { get: () => mockGuided },
));
const mockCheckEmail = jest.fn();
// The calendar (step 3) pulls in image files jest cannot read. This stand-in picks one date.
jest.mock('react-native-ui-datepicker', () => {
    // Spelled this way so NativeWind's babel pass leaves it alone inside a mock factory.
    const make = require('react')['create' + 'Element'];
    const { Text } = require('react-native');
    return ({ onChange }: any) => make(Text, { onPress: () => onChange({ date: new Date(1998, 4, 12) }) }, 'pick-a-date');
});
const mockCheckPhone = jest.fn();
// The photo step needs a picker to fill: this stand-in adds two photos.
jest.mock('@/components/auth/artist-registration/Step5Media', () => ({
    Step5Media: ({ setPhotos }: any) => {
        const make = require('react')['create' + 'Element'];
        const { Text } = require('react-native');
        return make(Text, { onPress: () => setPhotos([{ uri: 'a' }, { uri: 'b' }]) }, 'add-two-photos');
    },
}));
const mockRegister = jest.fn();
jest.mock('@/services/authService', () => ({
    __esModule: true,
    default: { checkPhone: (...a: unknown[]) => mockCheckPhone(...a), register: (...a: unknown[]) => mockRegister(...a) },
}));
// Reanimated's bundled mock leaves this one out.
jest.mock('react-native-reanimated', () => ({
    ...require('react-native-reanimated/mock'),
    useReducedMotion: () => false,
}));
jest.mock('@/hooks/useAuthQueries', () => ({ useCheckEmail: () => ({ mutateAsync: mockCheckEmail }) }));
let mockRole = 'artist';
let mockBeforeRemove: (e: unknown) => void;
// One object, as in the app, so the back listener is not re-added on every render.
const mockNavigation = {
    addListener: (_: string, listener: (e: unknown) => void) => { mockBeforeRemove = listener; return () => {}; },
};
jest.mock('expo-router', () => ({
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({ role: mockRole }),
    useNavigation: () => mockNavigation,
    Stack: { Screen: () => null },
}));

const hidden = { includeHiddenElements: true };
const PLACEHOLDER = { email: 'you@example.com', password: 'At least 8 characters' };
type Name = keyof typeof PLACEHOLDER;

/** The sheet's own input, not the field on the screen behind it. */
const input = (name: Name) =>
    within(screen.getByTestId(`guided-slot-${name}`, hidden)).getByPlaceholderText(PLACEHOLDER[name], hidden);
const isOpen = () => screen.getByTestId('guided-sheet', hidden).props['aria-hidden'] === false;
const message = () => [screen.getByTestId('guided-message', hidden).props.children].flat().join('');
const wait = (ms = 400) => act(async () => { jest.advanceTimersByTime(ms); });
const type = (name: Name, value: string) => fireEvent.changeText(input(name), value);
const next = async (name: Name) => { fireEvent(input(name), 'submitEditing'); await wait(); };
const press = (testID: string) => fireEvent.press(screen.getByTestId(testID, hidden));
/** The input focus() was last called on: that is where the keyboard is. */
const focused = () => (TextInput as any).prototype.focus.mock.contexts.at(-1)?.props.accessibilityLabel;
const arrive = async () => { render(<RegisterScreen />); await wait(400); };

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockGuided = true;
    mockRole = 'artist';
    mockCheckEmail.mockResolvedValue({ exists: false });
    mockCheckPhone.mockResolvedValue({ exists: false });
});
afterEach(() => {
    act(() => { jest.runOnlyPendingTimers(); });
    jest.useRealTimers();
});

it('asks for the email, then the password, and closes only after the password', async () => {
    await arrive();
    expect(isOpen()).toBe(true);
    expect(focused()).toBe("What's your email?");

    await next('email');
    expect(message()).toBe('Please enter a valid email');

    type('email', 'new@example.com');
    await next('email');
    expect(isOpen()).toBe(true);
    expect(focused()).toBe('Choose a password');

    type('password', 'short');
    await next('password');
    expect(message()).toBe('Password must be at least 8 characters');

    type('password', 'long enough');
    await next('password');
    expect(isOpen()).toBe(false);

    fireEvent.press(screen.getByText('Continue'));
    await wait();
    expect(screen.queryByPlaceholderText(PLACEHOLDER.email, hidden)).toBeNull(); // on step 2
});

it('keeps a registered email on the email question', async () => {
    mockCheckEmail.mockResolvedValue({ exists: true });
    await arrive();
    type('email', 'taken@example.com');
    await next('email');
    expect(isOpen()).toBe(true);
    expect(message()).toBe('That email is already registered. Try logging in.');
    expect(focused()).toBe("What's your email?");
});

it('survives a second Enter, an edit and a close while the email is being checked', async () => {
    await arrive();
    type('email', 'a@example.com');
    fireEvent(input('email'), 'submitEditing');
    fireEvent(input('email'), 'submitEditing');
    expect(message()).toBe('Checking…');
    expect(mockCheckEmail).toHaveBeenCalledTimes(1);

    type('email', 'b@example.com');
    await wait();
    expect(focused()).toBe("What's your email?"); // edited meanwhile: not moved on

    fireEvent(input('email'), 'submitEditing');
    press('guided-close');
    await wait();
    expect(isOpen()).toBe(false); // closed meanwhile: stays closed
});

it('goes back within the step, closes, and reopens at the field tapped', async () => {
    await arrive();
    expect(screen.queryByTestId('guided-back', hidden)).toBeNull(); // none on the first question

    type('email', 'a@example.com');
    await next('email');
    press('guided-back');
    expect(focused()).toBe("What's your email?");

    press('guided-close');
    expect(isOpen()).toBe(false);
    press('guided-open-password');
    expect(isOpen()).toBe(true);
    expect(focused()).toBe('Choose a password');
});

it("takes the phone's back button as one question back, then close", async () => {
    await arrive();
    type('email', 'a@example.com');
    await next('email');
    const back = () => {
        const event = { data: { action: { type: 'GO_BACK' } }, preventDefault: jest.fn() };
        act(() => mockBeforeRemove(event));
        return event.preventDefault;
    };
    expect(back()).toHaveBeenCalled();
    expect(focused()).toBe("What's your email?");
    expect(back()).toHaveBeenCalled();
    expect(isOpen()).toBe(false);
    expect(back()).not.toHaveBeenCalled(); // nothing left to close: leave sign-up
});

it('reopens at the missing answer when Continue is tapped too soon', async () => {
    await arrive();
    type('email', 'a@example.com');
    press('guided-close');
    fireEvent.press(screen.getByText('Continue'));
    expect(isOpen()).toBe(true);
    expect(focused()).toBe('Choose a password');
    expect(message()).toBe('Password must be at least 8 characters');
});

it("leaves today's screen alone when the switch is off", async () => {
    mockGuided = false;
    await arrive();
    expect(screen.queryByTestId('guided-sheet', hidden)).toBeNull();
    expect(screen.queryByTestId('guided-open-email', hidden)).toBeNull();
    expect(screen.getByPlaceholderText(PLACEHOLDER.email).props.editable).not.toBe(false);
    fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('Please enter a valid email')).toBeTruthy();
});

it('does not open the sheet while Continue is still checking the email', async () => {
    await arrive();
    type('email', 'a@example.com');
    await next('email');
    type('password', 'long enough');
    await next('password');
    fireEvent.press(screen.getByText('Continue'));
    press('guided-open-email'); // tapped during the wait
    expect(isOpen()).toBe(false);
    await wait();
    expect(screen.queryByPlaceholderText(PLACEHOLDER.email, hidden)).toBeNull(); // on step 2
});

it('hides the screen behind the sheet from screen readers on iPhone and Android', async () => {
    await arrive();
    // The prop itself: iOS ignores the Android one, which the queries above already honour.
    const behind = () => screen.UNSAFE_getByType('SafeAreaView' as any).props;
    expect(behind()).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    press('guided-close');
    expect(behind()).toMatchObject({ accessibilityElementsHidden: false, importantForAccessibility: 'auto' });
});

/* ─── Every step ─── */
const slot = (name: string) => within(screen.getByTestId(`guided-slot-${name}`, hidden));
const box = (name: string) => slot(name).UNSAFE_getByType(TextInput);
const fill = (name: string, value: string) => fireEvent.changeText(box(name), value);
const enter = async (name: string) => { fireEvent(box(name), 'submitEditing'); await wait(); };
const pick = async (name: string, testID: string) => { fireEvent.press(slot(name).getByTestId(testID, hidden)); await wait(); };
const done = async () => { press('guided-next'); await wait(); };
// Twice: Continue may first ask the server, and only then does the next step open its sheet.
const proceed = async (label = 'Continue') => { fireEvent.press(screen.getByText(label)); await wait(); await wait(); };
const eyebrow = () => screen.getByTestId('guided-sheet', hidden);

const dobBox = (part: 'DD' | 'MM' | 'YYYY') => slot('dob').getByPlaceholderText(part, hidden);
const typeDob = async () => {
    fireEvent.changeText(dobBox('DD'), '12');
    fireEvent.changeText(dobBox('MM'), '05');
    fireEvent.changeText(dobBox('YYYY'), '1998');
    await wait();
};

/** Steps 1 to 3, which both roles share. */
const throughSharedSteps = async () => {
    await arrive();
    fill('email', 'new@example.com');
    await enter('email');
    fill('password', 'long enough');
    await enter('password');
    await proceed();

    fill('fullName', 'Test Person');
    await enter('fullName');
    await enter('stageName'); // optional: next with nothing typed
    fill('phone', '9000000000');
    await enter('phone');
    expect(isOpen()).toBe(false);
    await proceed();

    await typeDob();
    expect(isOpen()).toBe(false); // a finished date moves on by itself
    await proceed();
};

it('opens each artist step by itself and closes after its last question', async () => {
    await throughSharedSteps();

    expect(isOpen()).toBe(true);
    expect(focused()).toBe('Year'); // a list does not raise the keyboard: the date was the last
    await pick('artistType', 'msms-opt-dancer');
    expect(slot('skills').getByTestId('msms-opt-Bollywood', hidden).props.accessibilityState.checked).toBe(true);
    await done();
    expect(focused()).toBe('Say a little about yourself');
    await enter('bio');
    expect(isOpen()).toBe(false);
    expect(mockRegister).not.toHaveBeenCalled();
});

it('keeps the keyboard up after a typed artist type, and will not leave skills empty', async () => {
    await throughSharedSteps();
    (TextInput as any).prototype.isFocused.mockReturnValueOnce(true); // typing in the type search
    fill('artistType', 'Beatboxer');
    await enter('artistType');
    expect(focused()).toBe('Pick your specialties');

    await done();
    expect(isOpen()).toBe(true);
    expect(message()).toBe('Please select at least one skill');
    fill('skills', 'Looping');
    await enter('skills'); // enter only adds
    expect(focused()).toBe('Pick your specialties');
    await done();
    expect(focused()).toBe('Say a little about yourself');
});

it('asks the Creative Lead for the company, then bio and specialties, then details', async () => {
    mockRole = 'creative_lead';
    await throughSharedSteps();

    expect(within(eyebrow()).getByText(/STEP\W+4/, hidden)).toBeTruthy();
    await enter('organizationName');
    expect(message()).toBe('Please enter your company name');
    fill('organizationName', 'Test Company');
    await enter('organizationName');
    await pick('organizerType', 'org-type-academy');
    expect(focused()).toBe('Which city are you in?');
    fill('city', 'Pune');
    await enter('city');
    expect(isOpen()).toBe(false);
    await proceed();

    expect(screen.queryByTestId('guided-sheet', hidden)).toBeNull(); // company visuals: no sheet
    await proceed('Skip for now');

    fill('orgBio', 'We stage things.');
    await enter('orgBio');
    await pick('services', 'msms-opt-DJ');
    await done();
    expect(isOpen()).toBe(false);
    await proceed('Next');

    for (const name of ['website', 'years', 'team']) await enter(name);
    await enter('instagram');
    expect(isOpen()).toBe(false);
    expect(mockRegister).not.toHaveBeenCalled(); // only Finish setup creates the account
    expect(screen.getByText('Finish setup')).toBeTruthy();
});

it('reopens at the phone question when sign-up finds the number taken', async () => {
    mockRegister.mockRejectedValue({ response: { data: { code: 'PHONE_TAKEN' } } });
    await throughSharedSteps();
    await pick('artistType', 'msms-opt-dancer');
    await done();
    await enter('bio');
    await proceed();
    await proceed('Skip for now');

    expect(isOpen()).toBe(true);
    expect(focused()).toBe('Your phone number?');
    expect(message()).toBe('That phone number is already registered. Try a different one.');
});

it('does not open a step again on the way back', async () => {
    await arrive();
    fill('email', 'new@example.com');
    await enter('email');
    fill('password', 'long enough');
    await enter('password');
    await proceed();
    press('guided-close');
    act(() => mockBeforeRemove({ data: { action: { type: 'GO_BACK' } }, preventDefault: jest.fn() }));
    await wait(800);
    expect(screen.getByTestId('guided-open-email', hidden)).toBeTruthy(); // on step 1
    expect(isOpen()).toBe(false);
});

it('leaves the Creative Lead steps alone when the switch is off', async () => {
    mockGuided = false;
    mockRole = 'creative_lead';
    await arrive();
    expect(screen.queryByTestId('guided-sheet', hidden)).toBeNull();
    expect(screen.queryByTestId('guided-open-email', hidden)).toBeNull();
});

/* ─── Switch off: today's sign-up, to the last step ─── */
const onScreenOnly = () => {
    expect(screen.queryByTestId('guided-sheet', hidden)).toBeNull();
    expect(screen.queryByTestId(/^guided-/, hidden)).toBeNull();
    for (const field of screen.UNSAFE_queryAllByType(TextInput)) expect(field.props.editable).not.toBe(false);
};
const typeInto = (placeholder: string | RegExp, value: string) =>
    fireEvent.changeText(screen.getByPlaceholderText(placeholder), value);

const plainSharedSteps = async () => {
    await arrive();
    onScreenOnly();
    typeInto(PLACEHOLDER.email, 'new@example.com');
    typeInto(PLACEHOLDER.password, 'long enough');
    await proceed();

    onScreenOnly();
    typeInto('e.g. Priya Sharma', 'Test Person');
    typeInto('+91 98765 43210', '9000000000');
    await proceed();
    expect(mockCheckPhone).toHaveBeenCalledWith({ phone: '9000000000' });

    onScreenOnly();
    await proceed();
    expect(screen.getByText('Please select your date of birth')).toBeTruthy();
    fireEvent.press(screen.getByText('DD / MM / YYYY'));
    fireEvent.press(screen.getByText('pick-a-date'));
    fireEvent.press(screen.getByText('Confirm'));
    await proceed();
};

it('walks the artist steps as before with the switch off', async () => {
    mockGuided = false;
    mockRegister.mockRejectedValue({ response: { data: { code: 'PHONE_TAKEN' } } });
    await plainSharedSteps();

    onScreenOnly();
    await proceed();
    expect(screen.getByText('Please choose your artist type')).toBeTruthy();
    fireEvent.press(screen.getByTestId('msms-field'));
    fireEvent.press(screen.getByTestId('msms-opt-dancer'));
    typeInto(/Describe your practice/, 'A bio');
    await proceed();

    await proceed('Skip for now');
    expect(mockRegister).toHaveBeenCalledTimes(1);
    // Back on the phone step, with the reason on the screen.
    expect(screen.getByText('That phone number is already registered. Try a different one.')).toBeTruthy();
    expect(screen.getByPlaceholderText('+91 98765 43210')).toBeTruthy();
});

it('walks the Creative Lead steps as before with the switch off', async () => {
    mockGuided = false;
    mockRole = 'creative_lead';
    await plainSharedSteps();

    onScreenOnly();
    await proceed(); // nothing filled in: Continue is disabled
    expect(screen.getByPlaceholderText(/Rhythm/)).toBeTruthy();
    typeInto(/Rhythm/, 'Test Company');
    fireEvent.press(screen.getByText('Select a type'));
    fireEvent.press(screen.getByTestId('org-type-academy'));
    expect(screen.getByText('Academy')).toBeTruthy(); // picked, and the pop-up is gone
    expect(screen.queryByTestId('org-type-academy')).toBeNull();
    typeInto('e.g. Pune', 'Pune');
    await proceed();

    await proceed('Skip for now');

    onScreenOnly();
    typeInto(/Tell people about your company/, 'We stage things.');
    fireEvent.press(screen.getByTestId('msms-field'));
    fireEvent.press(screen.getByTestId('msms-opt-DJ'));
    await proceed('Next');

    onScreenOnly();
    typeInto(/yourcompany/, 'https://example.com');
    typeInto('e.g. 5', '5');
    typeInto('e.g. 12', '12');
    typeInto('yourhandle', '@handle');
    expect(screen.getByPlaceholderText('yourhandle').props.value).toBe('handle');
    expect(screen.getByText('Finish setup')).toBeTruthy();
    expect(mockRegister).not.toHaveBeenCalled();
});

it('keeps the keyboard through Continue on a phone browser, but not onto a list', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    const had = (global as any).document;
    (global as any).document = { activeElement: null };
    const focusedSince = (from: number) => (TextInput as any).prototype.focus.mock.contexts.slice(from)
        .map((c: any) => c.props.accessibilityLabel);
    const count = () => (TextInput as any).prototype.focus.mock.contexts.length;
    try {
        await arrive();
        fill('email', 'new@example.com');
        await enter('email');
        fill('password', 'long enough');
        await enter('password');
        let from = count();
        await proceed();
        expect(focusedSince(from)).toEqual(['Loading the next question', "What's your name?"]);

        fill('fullName', 'Test Person');
        await enter('fullName');
        await enter('stageName');
        await enter('phone');
        await proceed();
        await typeDob();
        from = count();
        await proceed(); // the craft step opens on a list
        expect(focusedSince(from)).not.toContain('Loading the next question');
    } finally {
        (global as any).document = had;
        os.restore();
    }
});

it('leaves the keyboard alone on the artist\'s last Continue', async () => {
    mockRegister.mockReturnValue(new Promise(() => {}));
    await throughSharedSteps();
    await pick('artistType', 'msms-opt-dancer');
    await done();
    await enter('bio');
    await proceed();

    const os = jest.replaceProperty(Platform, 'OS', 'web');
    const had = (global as any).document;
    (global as any).document = { activeElement: null };
    try {
        fireEvent.press(screen.getByText('add-two-photos')); // redraws as web, with the hidden input
        expect(screen.getByTestId('keyboard-hold', hidden)).toBeTruthy();
        const before = (TextInput as any).prototype.focus.mock.calls.length;
        await proceed('Create account');
        expect(mockRegister).toHaveBeenCalledTimes(1);
        expect((TextInput as any).prototype.focus.mock.calls.length).toBe(before);
    } finally {
        (global as any).document = had;
        os.restore();
    }
});

/* iPhone and Android drop the keyboard if a focused input is moved to another parent, and React
   Native moves it when a wrapper above it starts or stops being "layout only" (view flattening,
   ViewShadowNode.cpp). Jest has no native views, so this checks the props that decide it. */
const holdsItsChildren = (props: any) => {
    const style = StyleSheet.flatten(props.style) ?? {};
    return props.collapsable === false
        || (style.pointerEvents ?? props.pointerEvents) === 'none'
        || (style.opacity ?? 1) !== 1 || !!style.transform || style.overflow === 'hidden'
        || !!props['aria-hidden'] || !!props['aria-modal'] || !!props.accessibilityElementsHidden
        || !!props.accessibilityViewIsModal || !!props.accessible;
};
const wrappers = (name: string) => {
    const out: boolean[] = [];
    for (let node: any = box(name); node; node = node.parent) {
        if (node.type === 'View') out.push(holdsItsChildren(node.props));
    }
    return out;
};

it('never moves an input to another parent while the sheet is up (phones drop the keyboard)', async () => {
    await arrive();
    const before = { email: wrappers('email'), password: wrappers('password') };
    expect(before.email.length).toBeGreaterThan(3);

    type('email', 'a@example.com');
    await next('email');
    expect(focused()).toBe('Choose a password');
    expect(wrappers('password')).toEqual(before.password);
    expect(wrappers('email')).toEqual(before.email);

    press('guided-close');
    expect(wrappers('password')).toEqual(before.password);
});

it('keeps inputs in place on the later steps and in the lists too', async () => {
    await arrive();
    fill('email', 'new@example.com');
    await enter('email');
    fill('password', 'long enough');
    await enter('password');
    await proceed();

    const names = () => ['fullName', 'stageName', 'phone'].map(wrappers);
    const first = names();
    fill('fullName', 'Test Person');
    await enter('fullName');
    expect(names()).toEqual(first);
    await enter('stageName');
    expect(names()).toEqual(first);
    await enter('phone');
    await proceed();
    await typeDob();
    await proceed();

    const craft = () => ['artistType', 'skills', 'bio'].map(wrappers);
    const before = craft();
    fill('artistType', 'Beatboxer');
    await enter('artistType');
    expect(craft()).toEqual(before);
    fill('skills', 'Looping');
    await enter('skills');
    await done();
    expect(focused()).toBe('Say a little about yourself');
    expect(craft()).toEqual(before);
});

it('types the date of birth as day, month, year, moving box to box', async () => {
    await arrive();
    fill('email', 'new@example.com');
    await enter('email');
    fill('password', 'long enough');
    await enter('password');
    await proceed();
    fill('fullName', 'Test Person');
    await enter('fullName');
    await enter('stageName');
    await enter('phone');
    await proceed();

    const contexts = () => (TextInput as any).prototype.focus.mock.contexts.map((c: any) => c.props.placeholder);
    expect(contexts().at(-1)).toBe('DD'); // the keyboard starts on the day
    fireEvent.changeText(dobBox('DD'), '12');
    expect(contexts().at(-1)).toBe('MM');
    fireEvent.changeText(dobBox('MM'), '05');
    expect(contexts().at(-1)).toBe('YYYY');
    expect(isOpen()).toBe(true);
    fireEvent.changeText(dobBox('YYYY'), '1998');
    await wait();
    expect(isOpen()).toBe(false);
});

it('keeps the sheet still while iPhone swaps the suggestion strip', async () => {
    const heard: Record<string, ((e: any) => void)[]> = {};
    const listen = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: (e: any) => void) => {
        (heard[name] ??= []).push(fn);
        return { remove: () => {} };
    }) as any);
    await arrive();
    const keyboard = (name: string, height: number) => act(() => {
        heard[name].forEach((fn) => fn({ endCoordinates: { height }, duration: 0, easing: 'keyboard' }));
    });
    const lifted = () => StyleSheet.flatten(screen.getByTestId('guided-panel', hidden).props.style).marginBottom;

    keyboard('keyboardWillShow', 328);
    expect(lifted()).toBe(328);
    keyboard('keyboardWillShow', 301); // moving to the password box
    expect(lifted()).toBe(328);
    keyboard('keyboardWillShow', 420); // a real change is followed
    expect(lifted()).toBe(420);
    keyboard('keyboardWillHide', 0);
    expect(lifted()).toBe(0);
    listen.mockRestore();
});

it('slides the words left and right and leaves the input where it is', async () => {
    const style = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID, hidden).props.style);
    const rest = (name: string) => style(`guided-title-${name}`).transform[0].translateX;
    await arrive();
    expect(rest('email')).toBe(0);
    expect(rest('password')).toBeGreaterThan(0);

    fill('email', 'new@example.com');
    await enter('email');
    fill('password', 'x'); // one more render, for the mocked animation
    expect(rest('email')).toBeLessThan(0);
    expect(rest('password')).toBe(0);
    for (const name of ['email', 'password']) expect(style(`guided-slot-${name}`).transform).toBeUndefined();

    press('guided-back');
    await wait();
    fill('email', 'again@example.com');
    expect(rest('email')).toBe(0);
    expect(rest('password')).toBeGreaterThan(0);
});
