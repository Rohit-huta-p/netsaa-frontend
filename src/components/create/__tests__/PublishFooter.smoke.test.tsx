// netsa-mobile/src/components/create/__tests__/PublishFooter.smoke.test.tsx
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import PublishFooter from '../PublishFooter';

describe('PublishFooter', () => {
  it('enables Publish and hides the block hint when publishing is allowed', () => {
    const onPublish = jest.fn();
    const { getByLabelText, queryByText } = render(
      <PublishFooter canPublish isLoading={false} onPublish={onPublish} onDraft={jest.fn()} />
    );
    const publish = getByLabelText('Publish');
    expect(publish.props.accessibilityState?.disabled).toBeFalsy();
    expect(queryByText(/Resolve required fixes/i)).toBeNull();
    fireEvent.press(publish);
    expect(onPublish).toHaveBeenCalledTimes(1);
  });

  it('disables Publish and shows the block hint when there are hard issues', () => {
    const onPublish = jest.fn();
    const { getByLabelText, getByText } = render(
      <PublishFooter canPublish={false} isLoading={false} onPublish={onPublish} onDraft={jest.fn()} />
    );
    const publish = getByLabelText('Publish');
    expect(publish.props.accessibilityState?.disabled).toBe(true);
    expect(getByText(/Resolve required fixes/i)).toBeTruthy();
    fireEvent.press(publish);
    expect(onPublish).not.toHaveBeenCalled();
  });

  it('always allows Save as draft', () => {
    const onDraft = jest.fn();
    const { getByLabelText } = render(
      <PublishFooter canPublish={false} isLoading={false} onPublish={jest.fn()} onDraft={onDraft} />
    );
    fireEvent.press(getByLabelText('Save draft'));
    expect(onDraft).toHaveBeenCalledTimes(1);
  });
});
