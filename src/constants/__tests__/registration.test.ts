import { artistTypeLabel } from '../registration';

it('sign-up saves the craft label the profile editor saves, not the wizard id', () => {
    expect(artistTypeLabel('dancer')).toBe('Dancer');
    expect(artistTypeLabel('anchor')).toBe('Anchor / MC');
    expect(artistTypeLabel('Beatboxer')).toBe('Beatboxer'); // not an id in the list
});
