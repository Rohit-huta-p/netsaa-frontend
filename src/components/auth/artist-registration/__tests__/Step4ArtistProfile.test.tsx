/** Artist sign-up step 4: the craft dropdown, typed crafts, and what both do to the skills. */
import React from 'react';

const TestRenderer = require('react-test-renderer');
import { Step4ArtistProfile } from '../Step4ArtistProfile';

function setup(artistType = 'dancer', skills = ['Kathak']) {
  const onTypeChange = jest.fn();
  let r: any;
  TestRenderer.act(() => {
    r = TestRenderer.create(
      <Step4ArtistProfile
        artistType={artistType}
        onTypeChange={onTypeChange}
        skills={skills}
        setSkills={() => {}}
        bio=""
        setBio={() => {}}
      />
    );
  });
  const find = (testID: string, handler = 'onPress') =>
    r.root.findAll((n: any) => n.props.testID === testID && typeof n.props[handler] === 'function');
  const press = (testID: string) => {
    const node = find(testID)[0]; // the type field comes before the skills field
    if (!node) throw new Error(`nothing to press with testID "${testID}"`);
    TestRenderer.act(() => { node.props.onPress(); });
  };
  const search = (text: string) => {
    TestRenderer.act(() => { find('msms-search', 'onChangeText')[0].props.onChangeText(text); });
  };
  const texts = () => r.root.findAll((n: any) => n.type === 'Text').map((n: any) => [n.props.children].flat().join(''));
  return { press, search, find, texts, onTypeChange };
}

describe('Step4ArtistProfile craft dropdown', () => {
  it('keeps the chosen skills when the current type is picked again', () => {
    const { press, onTypeChange } = setup();
    press('msms-field');
    press('msms-opt-dancer');
    expect(onTypeChange).not.toHaveBeenCalled();
  });

  it('switches to the new type and its default skills, and closes', () => {
    const { press, find, onTypeChange } = setup();
    press('msms-field');
    press('msms-opt-singer');
    expect(onTypeChange).toHaveBeenCalledWith('singer', ['Bollywood Playback', 'Folk']);
    expect(find('msms-search', 'onChangeText')).toHaveLength(0);
  });

  it('takes a typed craft, with no default skills', () => {
    const { press, search, find, onTypeChange } = setup();
    press('msms-field');
    search('  Beatboxer ');
    press('msms-addrow');
    expect(onTypeChange).toHaveBeenCalledWith('Beatboxer', []);
    expect(find('msms-search', 'onChangeText')).toHaveLength(0);
  });

  it('keeps the skills when the typed craft is typed again in another case', () => {
    const { press, search, onTypeChange } = setup('Beatboxer', ['Loop station']);
    press('msms-field');
    search('beatboxer');
    press('msms-addrow');
    expect(onTypeChange).not.toHaveBeenCalled();
  });

  it('keeps the typed skills when one typed craft is corrected to another', () => {
    const { press, search, onTypeChange } = setup('Beatboxr', ['Loop station']);
    press('msms-field');
    search('Beatboxer');
    press('msms-addrow');
    expect(onTypeChange).toHaveBeenCalledWith('Beatboxer', ['Loop station']);
  });

  it('takes what was typed on the return key: a listed name picks it, anything else is added', () => {
    const { press, search, find, onTypeChange } = setup('', []);
    const submit = () => TestRenderer.act(() => { find('msms-search', 'onSubmitEditing')[0].props.onSubmitEditing(); });
    press('msms-field');
    search('SINGER');
    submit();
    expect(onTypeChange).toHaveBeenLastCalledWith('singer', ['Bollywood Playback', 'Folk']);
    press('msms-field');
    search('Poet');
    submit();
    expect(onTypeChange).toHaveBeenLastCalledWith('Poet', []);
    expect(find('msms-search', 'onChangeText')).toHaveLength(0);
  });

  it('offers no Add for the name of a listed craft', () => {
    const { press, search, find } = setup('', []);
    press('msms-field');
    search('DANCER');
    expect(find('msms-addrow')).toHaveLength(0);
    expect(find('msms-opt-dancer').length).toBeGreaterThan(0);
  });

  it('asks a typed craft for its skills', () => {
    const { texts } = setup('Beatboxer', []);
    expect(texts()).toEqual(expect.arrayContaining(['Beatboxer', 'SKILLS', 'Add your skills']));
  });

  it('survives a typed craft that is also an object property name', () => {
    const { texts } = setup('constructor', []);
    expect(texts()).toEqual(expect.arrayContaining(['constructor', 'SKILLS']));
  });
});
