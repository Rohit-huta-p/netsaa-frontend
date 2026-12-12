/**
 * InlineEdit — the "Edit in Preview" focus affordance: the V1 glow shows on the
 * field only while it's focused, and the caret lands at the end of the text on focus.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import InlineEdit from '../InlineEdit';

describe('InlineEdit — focus glow + caret-to-end', () => {
  it('shows the glow only while the field is focused', () => {
    const { getByLabelText, queryByTestId } = render(
      <InlineEdit value="Kathak" onChangeText={() => {}} accessibilityLabel="title" />,
    );
    // unfocused → no glow (replaces the old always-on underline)
    expect(queryByTestId('edit-focus-glow')).toBeNull();

    fireEvent(getByLabelText('title'), 'focus');
    expect(queryByTestId('edit-focus-glow')).toBeTruthy();

    fireEvent(getByLabelText('title'), 'blur');
    expect(queryByTestId('edit-focus-glow')).toBeNull();
  });

  it('drops the caret at the end of the text on focus', () => {
    const value = 'Kathak Foundations';
    const { getByLabelText } = render(
      <InlineEdit value={value} onChangeText={() => {}} accessibilityLabel="title" />,
    );
    fireEvent(getByLabelText('title'), 'focus');
    expect(getByLabelText('title').props.selection).toEqual({ start: value.length, end: value.length });
  });
});
