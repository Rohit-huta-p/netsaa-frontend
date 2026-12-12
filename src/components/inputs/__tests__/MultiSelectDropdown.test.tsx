/**
 * MultiSelectDropdown — tap-outside-to-close.
 *
 * The inline options panel can't catch outside taps on its own, so an invisible
 * full-bleed scrim ("Close menu") sits behind it and closes the dropdown.
 * Toggling a row keeps the dropdown open (multi-select).
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { MultiSelectDropdown } from '../MultiSelectDropdown';

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
];

describe('MultiSelectDropdown', () => {
  it('closes when the outside scrim is tapped', () => {
    // value=[] so no pill repeats an option label once the menu closes.
    const { getByLabelText, queryByText } = render(
      <MultiSelectDropdown
        value={[]}
        options={OPTIONS}
        onChange={jest.fn()}
        accessibilityLabel="Performer type"
      />
    );
    expect(queryByText('Alpha')).toBeNull(); // closed by default

    fireEvent.press(getByLabelText('Performer type')); // open
    expect(queryByText('Alpha')).not.toBeNull();

    fireEvent.press(getByLabelText('Close menu')); // tap outside
    expect(queryByText('Alpha')).toBeNull();
  });

  it('tapping a row toggles it and keeps the dropdown open', () => {
    const onChange = jest.fn();
    const { getByLabelText, getByText, queryByText } = render(
      <MultiSelectDropdown
        value={[]}
        options={OPTIONS}
        onChange={onChange}
        accessibilityLabel="Performer type"
      />
    );
    fireEvent.press(getByLabelText('Performer type'));
    fireEvent.press(getByText('Beta'));
    expect(onChange).toHaveBeenCalledWith(['b']);
    expect(queryByText('Alpha')).not.toBeNull(); // still open
  });
});
