import { Briefcase, MessageCircleQuestionMark, MessageCircleReply, Pencil } from 'lucide-react-native';
import {
  getNotifConfig, matchesCategory, filterByCategory, bucketCounts, formatStamp, resolveNotifCopy,
  resolveNotifTarget, resolvePushTarget,
} from '../notificationsTheme';

const mk = (over: Partial<{ type: string; subtype: string }> = {}) =>
  ({ type: 'gig', subtype: 'gig.application.received', ...over } as any);

describe('getNotifConfig', () => {
  test('subtype wins over type, carries eyebrow', () => {
    const c = getNotifConfig(mk({ subtype: 'gig.application.hired' }));
    expect(c.semantic).toBe('green');
    expect(c.eyebrow).toBe('Hired');
  });
  test('unknown subtype falls back to type', () => {
    expect(getNotifConfig(mk({ subtype: 'gig.weird' })).semantic).toBe('orange');
  });
  test('unknown type + subtype falls back to muted bell', () => {
    expect(getNotifConfig(mk({ type: 'weird', subtype: 'weird.x' })).semantic).toBe('muted');
  });
  test('cancelled/failed are red, rejected is muted', () => {
    expect(getNotifConfig(mk({ type: 'event', subtype: 'event.cancelled' })).semantic).toBe('red');
    expect(getNotifConfig(mk({ type: 'payment', subtype: 'payment.failed' })).semantic).toBe('red');
    expect(getNotifConfig(mk({ type: 'gig', subtype: 'gig.application.rejected' })).semantic).toBe('muted');
  });
  test('profile.viewed is a purple social notification', () => {
    expect(getNotifConfig(mk({ type: 'profile', subtype: 'profile.viewed' })).semantic).toBe('purple');
  });
  test('polished subtypes resolve precisely (no type-level fallback)', () => {
    expect(getNotifConfig(mk({ type: 'contract', subtype: 'contract.cancelled' })).semantic).toBe('red');
    expect(getNotifConfig(mk({ type: 'payment', subtype: 'payment.refund.completed' })).semantic).toBe('green');
    const deadline = getNotifConfig(mk({ type: 'gig', subtype: 'gig.deadline.approaching' }));
    expect(deadline.semantic).toBe('amber');
    expect(deadline.eyebrow).toBe('Deadline');
  });
});

describe('categories', () => {
  test('contract + payment fold into gigs; message into network; system → All only', () => {
    expect(matchesCategory({ type: 'contract' } as any, 'gigs')).toBe(true);
    expect(matchesCategory({ type: 'payment' } as any, 'gigs')).toBe(true);
    expect(matchesCategory({ type: 'message' } as any, 'network')).toBe(true);
    expect(matchesCategory({ type: 'profile' } as any, 'network')).toBe(true); // profile views → Network
    expect(matchesCategory({ type: 'system' } as any, 'gigs')).toBe(false);
    expect(matchesCategory({ type: 'system' } as any, 'all')).toBe(true);
  });
  test('bucketCounts and filterByCategory agree', () => {
    const list = [
      mk(),
      mk({ type: 'event', subtype: 'event.reminder' }),
      mk({ type: 'message', subtype: 'message.new' }),
      mk({ type: 'system', subtype: 'system.alert' }),
    ];
    const c = bucketCounts(list);
    expect(c.all).toBe(4);
    expect(c.gigs).toBe(1);
    expect(c.events).toBe(1);
    expect(c.network).toBe(1);
    expect(filterByCategory(list, 'gigs')).toHaveLength(1);
    expect(filterByCategory(list, 'all')).toHaveLength(4);
  });
});

describe('formatStamp', () => {
  test('compacts minutes and hours', () => {
    const now = Date.now();
    expect(formatStamp(new Date(now - 30 * 1000).toISOString())).toBe('now');
    expect(formatStamp(new Date(now - 5 * 60000).toISOString())).toBe('5m');
    expect(formatStamp(new Date(now - 3 * 3600000).toISOString())).toBe('3h');
  });
});

describe('resolveNotifCopy', () => {
  const nt = (over: any = {}) => ({
    _id: 'n', userId: 'u', type: 'connection', subtype: 'connection.request',
    title: 'New Connection Request', message: '', isRead: false,
    createdAt: '', updatedAt: '', ...over,
  } as any);

  test('connection request leads with the actor name', () => {
    const c = resolveNotifCopy(nt({ actorId: { _id: 'a', displayName: 'Priya Menon' } }));
    expect(c.title).toBe('Priya Menon wants to connect');
  });

  test('drops the generic connect body but keeps a real personal note', () => {
    expect(resolveNotifCopy(nt({ message: 'Someone wants to connect with you' })).body).toBeUndefined();
    expect(resolveNotifCopy(nt({ message: 'Loved your Kathak reel!' })).body).toBe('Loved your Kathak reel!');
  });

  test('falls back to the server title when there is no actor name', () => {
    expect(resolveNotifCopy(nt({ actorId: undefined })).title).toBe('New Connection Request');
  });

  test('hired: eyebrow carries the state, title carries the gig name', () => {
    const c = resolveNotifCopy(nt({
      type: 'gig', subtype: 'gig.application.hired', title: 'Congratulations! You Got the Gig',
      message: 'You\'ve been hired for "Kathak lead"',
    }));
    expect(c.title).toBe('Kathak lead');
    expect(c.body).toBeUndefined();
  });

  test('payment success is stated plainly (pay-as-fact)', () => {
    const c = resolveNotifCopy(nt({
      type: 'payment', subtype: 'payment.success', title: 'Payment Successful',
      message: 'Your payment of ₹2000 was successful',
    }));
    expect(c.title).toBe('Payment received');
    expect(c.body).toBe('Your payment of ₹2000 was successful');
  });

  test('untemplated subtype passes server copy through unchanged', () => {
    const c = resolveNotifCopy(nt({
      type: 'system', subtype: 'system.alert', title: 'Scheduled maintenance', message: 'Back at 2am',
    }));
    expect(c.title).toBe('Scheduled maintenance');
    expect(c.body).toBe('Back at 2am');
  });

  /* ── Follow feature (Phase 2): followed-organizer posts + new follower ── */
  test('gig posted by a followed organizer: name leads, gig title is the body', () => {
    const c = resolveNotifCopy(nt({
      type: 'gig', subtype: 'gig.posted.by_followed', title: 'New gig posted',
      message: 'Mehfil Collective just posted a gig: "Lead dancer — Diwali gala"',
      actorId: { _id: 'o', displayName: 'Mehfil Collective' },
    }));
    expect(c.title).toBe('Mehfil Collective posted a gig');
    expect(c.body).toBe('Lead dancer — Diwali gala');
  });

  test('event posted by a followed organizer: name-led title, event title body', () => {
    const c = resolveNotifCopy(nt({
      type: 'event', subtype: 'event.posted.by_followed', title: 'New event posted',
      message: 'Mehfil Collective just posted an event: "Kathak workshop"',
      actorId: { _id: 'o', displayName: 'Mehfil Collective' },
    }));
    expect(c.title).toBe('Mehfil Collective posted an event');
    expect(c.body).toBe('Kathak workshop');
  });

  test('posted-by-followed falls back to server title when there is no actor name', () => {
    const c = resolveNotifCopy(nt({
      type: 'gig', subtype: 'gig.posted.by_followed', title: 'New gig posted',
      message: 'Someone you follow just posted a gig: "Tabla accompanist"', actorId: undefined,
    }));
    expect(c.title).toBe('New gig posted');
    expect(c.body).toBe('Tabla accompanist');
  });

  test('new follower: name-led, no body; falls back to "New follower"', () => {
    expect(
      resolveNotifCopy(nt({
        type: 'follow', subtype: 'follow.started', title: 'New follower',
        message: 'Someone started following you', actorId: { _id: 'a', displayName: 'Priya Menon' },
      })),
    ).toEqual({ title: 'Priya Menon started following you' });
    expect(
      resolveNotifCopy(nt({ type: 'follow', subtype: 'follow.started', title: 'New follower', actorId: undefined })).title,
    ).toBe('New follower');
  });
});

describe('follow feature — config + categories', () => {
  test('posted-by-followed keeps the gig/event colour; new-follower is orange', () => {
    expect(getNotifConfig(mk({ type: 'gig', subtype: 'gig.posted.by_followed' })).semantic).toBe('orange');
    expect(getNotifConfig(mk({ type: 'event', subtype: 'event.posted.by_followed' })).semantic).toBe('amber');
    expect(getNotifConfig(mk({ type: 'follow', subtype: 'follow.started' })).semantic).toBe('orange');
  });

  test('new-follower folds into Network; posted gig/event stay in Gigs/Events', () => {
    expect(matchesCategory({ type: 'follow' } as any, 'network')).toBe(true);
    expect(matchesCategory({ type: 'gig' } as any, 'gigs')).toBe(true);   // gig.posted.by_followed is type gig
    expect(matchesCategory({ type: 'event' } as any, 'events')).toBe(true);
  });
});

/* ── Gig discussion + edit notifications (BE #81 gig.comment.*, BE #84 gig.updated) ──
 * Copy below is what the merged users-service factory stores: type 'gig', the server
 * title/body (name-led body, so the card shows it as-is), route 'gig-details'. */
describe('gig discussion + edit subtypes', () => {
  const NEW = [
    {
      subtype: 'gig.comment.received', Icon: MessageCircleQuestionMark, semantic: 'orange',
      title: 'New question on your gig', body: 'Priya Menon asked a question on "Kathak lead"',
    },
    {
      subtype: 'gig.comment.reply', Icon: MessageCircleReply, semantic: 'orange',
      title: 'New reply', body: 'Priya Menon replied to your comment on "Kathak lead"',
    },
    {
      subtype: 'gig.updated', Icon: Pencil, semantic: 'amber',
      title: 'Gig Updated', body: '"Kathak lead" was updated (date, pay)',
    },
  ] as const;

  const row = (subtype: string, over: any = {}) => ({
    _id: 'n1', userId: 'u1', type: 'gig', subtype, title: '', message: '',
    isRead: false, createdAt: '', updatedAt: '', ...over,
  } as any);

  test.each(NEW)('$subtype resolves by its exact subtype: own icon + accent, no eyebrow', ({ subtype, Icon, semantic }) => {
    const c = getNotifConfig(mk({ subtype }));
    expect(c.Icon).toBe(Icon);
    expect(c.Icon).not.toBe(Briefcase);   // orange alone can't prove this — it's also the `gig` type fallback
    expect(c.semantic).toBe(semantic);
    expect(c.eyebrow).toBeUndefined();    // server title already names the state
  });

  test('gig.updated is the amber "changed, take a look" family (cf. event.updated); comments are orange', () => {
    expect(getNotifConfig(mk({ subtype: 'gig.updated' })).semantic)
      .toBe(getNotifConfig(mk({ type: 'event', subtype: 'event.updated' })).semantic);
  });

  test.each(NEW)('$subtype shows the server title + body verbatim, even with an actor name', ({ subtype, title, body }) => {
    const actorId = { _id: 'a1', displayName: 'Priya Menon' };
    expect(resolveNotifCopy(row(subtype, { title, message: body, actorId }))).toEqual({ title, body });
    // the raw backend field name (`body`, no `message`) resolves the same
    expect(resolveNotifCopy(row(subtype, { title, body, actorId }))).toEqual({ title, body });
  });

  test('all three fall under the Gigs bucket, same as every other gig notification', () => {
    const list = [
      ...NEW.map((n) => mk({ subtype: n.subtype })),
      mk({ type: 'event', subtype: 'event.updated' }),
      mk({ type: 'message', subtype: 'message.new' }),
    ];
    NEW.forEach((n) => {
      expect(matchesCategory(mk({ subtype: n.subtype }), 'gigs')).toBe(true);
      expect(matchesCategory(mk({ subtype: n.subtype }), 'events')).toBe(false);
      expect(matchesCategory(mk({ subtype: n.subtype }), 'network')).toBe(false);
    });
    expect(bucketCounts(list)).toEqual({ all: 5, gigs: 3, events: 1, network: 1 });
    expect(filterByCategory(list, 'gigs').map((n) => n.subtype)).toEqual(NEW.map((n) => n.subtype));
  });
});

describe('resolveNotifTarget', () => {
  const tap = (subtype: string, data?: any) => resolveNotifTarget({ subtype, data } as any);
  const ROUTE = 'gig-details';

  const COMMENT = ['gig.comment.received', 'gig.comment.reply'];

  test.each(COMMENT)('%s opens the gig on its Discussion, aimed at the new comment', (subtype) => {
    // params.commentId is the NEW comment — for a reply, the reply itself.
    expect(tap(subtype, { route: ROUTE, params: { gigId: 'g1', commentId: 'c9' } }))
      .toBe('/gigs/g1?tab=discussion&commentId=c9');
  });

  test.each(COMMENT)('%s with a missing or unsafe commentId still opens the Discussion', (subtype) => {
    // No target to aim at, but the tap was about a comment — land where comments live.
    // The id is validated, never interpolated raw, so it can't smuggle in other params.
    [undefined, null, '', 42, '../x', 'a/b', 'a?b', 'a&tab=details', 'c 9'].forEach((commentId) => {
      expect(tap(subtype, { route: ROUTE, params: { gigId: 'g1', commentId } })).toBe('/gigs/g1?tab=discussion');
    });
    expect(tap(subtype, { route: ROUTE, params: { gigId: 'g1' } })).toBe('/gigs/g1?tab=discussion');
  });

  test('gig.updated opens the gig itself — no tab, no commentId, even if params carries one', () => {
    expect(tap('gig.updated', { route: ROUTE, params: { gigId: 'g1' } })).toBe('/gigs/g1');
    expect(tap('gig.updated', { route: ROUTE, params: { gigId: 'g1', commentId: 'c9' } })).toBe('/gigs/g1');
  });

  test('falls back to the server route when the gigId is missing or unsafe — comment subtypes included', () => {
    [undefined, null, '', 42, '../x', 'a/b', 'a?b', 'g 1'].forEach((gigId) => {
      expect(tap('gig.updated', { route: ROUTE, params: { gigId } })).toBe(ROUTE);
      COMMENT.forEach((subtype) => {
        expect(tap(subtype, { route: ROUTE, params: { gigId, commentId: 'c9' } })).toBe(ROUTE);
      });
    });
    expect(tap('gig.comment.reply', { route: ROUTE })).toBe(ROUTE);   // no params at all
  });

  test('only acts on the gig-details route name', () => {
    expect(tap('gig.updated', { route: '/gigs/g9', params: { gigId: 'g1' } })).toBe('/gigs/g9');
    expect(tap('gig.updated', { route: 'gig-applications', params: { gigId: 'g1' } })).toBe('gig-applications');
    COMMENT.forEach((subtype) => {
      expect(tap(subtype, { route: '/gigs/g9', params: { gigId: 'g1', commentId: 'c9' } })).toBe('/gigs/g9');
      expect(tap(subtype, { route: 'gig-applications', params: { gigId: 'g1', commentId: 'c9' } })).toBe('gig-applications');
    });
  });

  test('every other gig-details subtype is unchanged — incl. gig.cancelled, whose gig is hard-deleted', () => {
    [
      'gig.cancelled', 'gig.deadline.approaching', 'gig.something.new',
    ].forEach((subtype) => {
      expect(tap(subtype, { route: ROUTE, params: { gigId: 'g1' } })).toBe(ROUTE);
      // …even if a commentId happens to ride along: only the two comment bells open Discussion.
      expect(tap(subtype, { route: ROUTE, params: { gigId: 'g1', commentId: 'c9' } })).toBe(ROUTE);
    });
  });

  test('no route → no target', () => {
    expect(tap('gig.updated', undefined)).toBeUndefined();
    expect(tap('gig.updated', { params: { gigId: 'g1' } })).toBeUndefined();
  });
});

/* ── The remaining gig bells: applicant statuses, follower, owner ──
 * Its own block so the #249 comment/edit tests above stay as they were. Rows carry
 * the exact `data` the users-service factory emits (notification.factory.ts):
 * `gig-details` + { gigId } for everything except gig.application.received
 * (`gig-applications` + { gigId, applicationId }). The comment subtypes are
 * deliberately not asserted here. */
describe('resolveNotifTarget — applicant, follower and owner bells', () => {
  const tap = (subtype: string | undefined, data?: any) => resolveNotifTarget({ subtype, data } as any);
  const ROUTE = 'gig-details';
  const APPLICANTS = 'gig-applications';
  const detail = { route: ROUTE, params: { gigId: 'g1' } };
  const owner = { route: APPLICANTS, params: { gigId: 'g1', applicationId: 'a7' } };

  test.each([
    ['gig.application.shortlisted', '/gigs/g1', detail],         // → the applicant: the gig itself
    ['gig.application.hired', '/gigs/g1', detail],
    ['gig.application.rejected', '/gigs/g1', detail],
    ['gig.posted.by_followed', '/gigs/g1', detail],              // → a follower: the gig itself
    // → the gig's owner: that gig's applicants, focused on the applicant who just applied
    ['gig.application.received', '/gigs/g1/applicants?focus=a7', owner],
    // → the board: the gig is HARD-DELETED (deleteGig) before this bell fires, so a detail link 404s into "Oops!"
    ['gig.cancelled', ROUTE, detail],
  ])('%s → %s', (subtype, expected, data) => {
    expect(tap(subtype, data)).toBe(expected);
  });

  test('applicationId focuses the applicant on the owner route, and is ignored everywhere else', () => {
    // owner route: appended as ?focus=
    expect(tap('gig.application.received', owner)).toBe('/gigs/g1/applicants?focus=a7');
    // gig-details route: applicationId is not part of that path
    expect(tap('gig.application.hired', { route: ROUTE, params: { gigId: 'g1', applicationId: 'a7' } })).toBe('/gigs/g1');
  });

  test('a missing or unsafe applicationId drops ?focus and lands on the plain list', () => {
    expect(tap('gig.application.received', { route: APPLICANTS, params: { gigId: 'g1' } })).toBe('/gigs/g1/applicants');
    [undefined, null, '', 42, '../x', 'a/b', 'a?b', 'a&stage=hired', 'a 7', {}, ['a7']].forEach((applicationId) => {
      expect(tap('gig.application.received', { route: APPLICANTS, params: { gigId: 'g1', applicationId } }))
        .toBe('/gigs/g1/applicants');
    });
  });

  test('falls back to the server route when the gigId is missing or unsafe — both rules', () => {
    [undefined, null, '', 42, '../x', 'a/b', 'a?b', 'g 1', {}, ['g1']].forEach((gigId) => {
      expect(tap('gig.application.hired', { route: ROUTE, params: { gigId } })).toBe(ROUTE);
      expect(tap('gig.posted.by_followed', { route: ROUTE, params: { gigId } })).toBe(ROUTE);
      expect(tap('gig.application.received', { route: APPLICANTS, params: { gigId } })).toBe(APPLICANTS);
    });
    expect(tap('gig.application.hired', { route: ROUTE })).toBe(ROUTE);               // no params at all
    expect(tap('gig.application.received', { route: APPLICANTS })).toBe(APPLICANTS);
  });

  test('gig-details opens the gig only for the allow-list — unknown, empty and prototype-ish subtypes fall back', () => {
    ['gig.deadline.approaching', 'gig.weird', '', 'constructor', '__proto__', 'toString'].forEach((subtype) => {
      expect(tap(subtype, detail)).toBe(ROUTE);
    });
    expect(tap(undefined, detail)).toBe(ROUTE);
  });

  test('gig-applications opens the applicants for gig.application.received or for NO subtype; any other subtype falls back', () => {
    expect(tap('gig.application.received', owner)).toBe('/gigs/g1/applicants?focus=a7');
    expect(tap('', owner)).toBe('/gigs/g1/applicants?focus=a7');          // an absent subtype (push): one emitter owns this route
    expect(tap(undefined, owner)).toBe('/gigs/g1/applicants?focus=a7');
    ['gig.updated', 'gig.cancelled', 'gig.application.hired', 'constructor', '__proto__'].forEach((subtype) => {
      expect(tap(subtype, owner)).toBe(APPLICANTS);                       // falls back whole: no path, so no ?focus either
    });
  });

  test('a route that is already a path is returned verbatim', () => {
    expect(tap('gig.application.hired', { route: '/gigs/g9', params: { gigId: 'g1' } })).toBe('/gigs/g9');
    expect(tap('gig.application.received', { route: '/gigs/g9/applicants', params: { gigId: 'g1' } })).toBe('/gigs/g9/applicants');
  });

  test('every other route name is untouched, even when params happen to carry a gigId', () => {
    [
      ['connection.request', 'connections'], ['message.new', 'chat'], ['follow.started', 'profile'],
      ['event.updated', 'event-details'], ['event.registration.success', 'event-details'],
      ['event.reservation.expiring', 'event-checkout'], ['payment.success', 'payment-receipt'],
      ['payment.failed', 'payment-retry'], ['contract.sent', 'contract-details'],
    ].forEach(([subtype, route]) => {
      expect(tap(subtype, { route, params: { gigId: 'g1' } })).toBe(route);
    });
  });

  test('no route → no target', () => {
    expect(tap('gig.application.received', { params: { gigId: 'g1' } })).toBeUndefined();
    expect(tap('gig.application.received', { route: '', params: { gigId: 'g1' } })).toBeUndefined();
  });
});

/* ── Push taps ──
 * `resolvePushTarget` feeds the SAME decision from the flat `data` of an
 * expo-notifications response. What differs on the wire: `params` can be a JSON
 * string (push.service.ts serializeData) and there is no `subtype` yet. */
describe('resolvePushTarget — the push-tap adapter', () => {
  const ROUTE = 'gig-details';
  const APPLICANTS = 'gig-applications';
  const push = (data: any) => resolvePushTarget(data);
  const asString = (p: object) => JSON.stringify(p);

  test.each([
    'gig.application.shortlisted', 'gig.application.hired', 'gig.application.rejected',
    'gig.posted.by_followed', 'gig.updated',
  ])('%s with a subtype opens the gig — object or JSON-string params', (subtype) => {
    expect(push({ route: ROUTE, subtype, notificationId: 'n1', params: { gigId: 'g1' } })).toBe('/gigs/g1');
    expect(push({ route: ROUTE, subtype, notificationId: 'n1', params: asString({ gigId: 'g1' }) })).toBe('/gigs/g1');
  });

  test('the owner bell opens that gig\'s applicants, focused — with a subtype, with none, and with serialized params', () => {
    const params = { gigId: 'g1', applicationId: 'a7' };
    expect(push({ route: APPLICANTS, subtype: 'gig.application.received', params })).toBe('/gigs/g1/applicants?focus=a7');
    expect(push({ route: APPLICANTS, params })).toBe('/gigs/g1/applicants?focus=a7');                // today's payload: no subtype
    expect(push({ route: APPLICANTS, params: asString(params) })).toBe('/gigs/g1/applicants?focus=a7');
    // a missing/unsafe applicationId drops ?focus but still opens the list
    expect(push({ route: APPLICANTS, params: { gigId: 'g1' } })).toBe('/gigs/g1/applicants');
    expect(push({ route: APPLICANTS, params: asString({ gigId: 'g1', applicationId: 'a&x' }) })).toBe('/gigs/g1/applicants');
    expect(push({ route: APPLICANTS, subtype: 'gig.updated', params })).toBe(APPLICANTS);   // another subtype on that route falls back
  });

  test('gig.cancelled stays on the board — with a subtype, serialized params, or no subtype at all', () => {
    expect(push({ route: ROUTE, subtype: 'gig.cancelled', params: { gigId: 'g1' } })).toBe(ROUTE);
    expect(push({ route: ROUTE, subtype: 'gig.cancelled', params: asString({ gigId: 'g1' }) })).toBe(ROUTE);
    expect(push({ route: ROUTE, params: { gigId: 'g1' } })).toBe(ROUTE);                   // fails closed: can't tell it from the others
  });

  test('a non-string subtype is ignored (fails closed)', () => {
    [42, true, null, {}, ['gig.application.hired']].forEach((subtype) => {
      expect(push({ route: ROUTE, subtype, params: { gigId: 'g1' } })).toBe(ROUTE);
    });
  });

  test('malformed or non-object `params` fall back to the route', () => {
    ['{not json', '', '"g1"', '[1]', 'null', '42', 7, true, ['g1'], undefined].forEach((params) => {
      expect(push({ route: ROUTE, subtype: 'gig.application.hired', params })).toBe(ROUTE);
      expect(push({ route: APPLICANTS, params })).toBe(APPLICANTS);
    });
  });

  test('every other route is passed through untouched', () => {
    expect(push({ route: 'chat', subtype: 'message.new', params: { conversationId: 'c1' } })).toBe('chat');
    expect(push({ route: 'connections', subtype: 'connection.request' })).toBe('connections');
    expect(push({ route: 'event-details', subtype: 'event.updated', params: { eventId: 'e1', gigId: 'g1' } })).toBe('event-details');
    expect(push({ route: '/gigs/g9', params: { gigId: 'g1' } })).toBe('/gigs/g9');         // already a path
  });

  test('no usable route → undefined (the caller opens the notifications screen)', () => {
    [undefined, null, {}, { route: '' }, { route: 42 }, { route: null }, { params: { gigId: 'g1' }, subtype: 'gig.application.hired' }]
      .forEach((data) => expect(push(data)).toBeUndefined());
  });
});
