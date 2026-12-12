import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { TagInput } from '../TagInput';

// Guards the "space commits the tag" fix: a space is no longer a delimiter, so a
// multi-word value like "basic dance" survives; comma, submit (return) and blur
// still commit, and an unmount (e.g. the wizard advancing) flushes a typed value.
describe('TagInput — commit triggers', () => {
  const setup = (value = '') => {
    const onChangeTags = jest.fn();
    const utils = render(
      <TagInput value={value} onChangeTags={onChangeTags} placeholder="Add a perk" />
    );
    const input = utils.getByPlaceholderText('Add a perk');
    return { onChangeTags, input, ...utils };
  };

  it('typing (spaces included) never commits — a multi-word value stays intact', () => {
    const { onChangeTags, input } = setup();
    fireEvent.changeText(input, 'basic dance');
    expect(onChangeTags).not.toHaveBeenCalled();
    fireEvent.changeText(input, 'basic dance '); // trailing space must NOT commit
    expect(onChangeTags).not.toHaveBeenCalled();
  });

  it('commits the whole value on submit (return)', () => {
    const { onChangeTags, input } = setup();
    fireEvent.changeText(input, 'basic dance');
    fireEvent(input, 'submitEditing');
    expect(onChangeTags).toHaveBeenCalledWith('basic dance');
  });

  it('commits on a trailing comma', () => {
    const { onChangeTags, input } = setup();
    fireEvent.changeText(input, 'stage combat,');
    expect(onChangeTags).toHaveBeenCalledWith('stage combat');
  });

  it('commits a typed value on blur', () => {
    const { onChangeTags, input } = setup();
    fireEvent.changeText(input, 'partner work');
    fireEvent(input, 'blur');
    expect(onChangeTags).toHaveBeenCalledWith('partner work');
  });

  it('flushes a typed value on unmount (covers "Next" when the field is not blurred)', () => {
    const { onChangeTags, input, unmount } = setup();
    fireEvent.changeText(input, 'green room');
    expect(onChangeTags).not.toHaveBeenCalled();
    unmount();
    expect(onChangeTags).toHaveBeenCalledWith('green room');
  });
});
