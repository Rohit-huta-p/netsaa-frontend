// netsa-mobile/src/components/create/PublishFooter.tsx
//
// Step-6 pinned footer — "Publish gig" hero + "Save as draft" link. Rendered by
// GigFormV2 OUTSIDE the form ScrollView (absolute, bottom-pinned, same as the
// Back/Next footer) so it stays reachable while the artist preview + readiness
// card scroll. The gigform-v2 finalized mockup pins `.footerPub` this way.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { SURFACE, BORDER } from '@/constants/formTokens';

export interface PublishFooterProps {
  /** Publish is gated on zero hard guardrail issues. */
  canPublish: boolean;
  /** A submit (draft or publish) is in flight. */
  isLoading: boolean;
  onPublish: () => void;
  onDraft: () => void;
}

export default function PublishFooter({
  canPublish,
  isLoading,
  onPublish,
  onDraft,
}: PublishFooterProps) {
  return (
    <View style={styles.wrap}>
      {!canPublish && (
        <Text style={styles.blockText}>Resolve required fixes above before publishing.</Text>
      )}
      <TouchableOpacity
        style={[styles.pubBtn, !canPublish && styles.pubBtnDisabled]}
        onPress={canPublish ? onPublish : undefined}
        disabled={!canPublish || isLoading}
        accessibilityRole="button"
        accessibilityLabel="Publish"
        accessibilityState={{ disabled: !canPublish || isLoading }}
      >
        {isLoading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Text style={styles.pubLabel}>Publish gig</Text>
            <ArrowRight size={17} color="#FFFFFF" />
          </>
        )}
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.draftLinkBtn}
        onPress={onDraft}
        disabled={isLoading}
        accessibilityRole="button"
        accessibilityLabel="Save draft"
      >
        <Text style={styles.draftLink}>Save as draft</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: SURFACE.footer,
    borderTopWidth: 1,
    borderTopColor: BORDER.separator,
  },
  blockText: {
    fontFamily: 'Outfit-Regular',
    fontSize: 12,
    color: '#F59E0B',
    textAlign: 'center',
    marginBottom: 10,
  },
  pubBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#FF6B35',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#FF6B35',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  pubBtnDisabled: { backgroundColor: '#52525B', opacity: 0.6, shadowOpacity: 0, elevation: 0 },
  pubLabel: { fontFamily: 'Outfit-Black', fontSize: 15, color: '#FFFFFF', letterSpacing: 0.3 },
  draftLinkBtn: { paddingVertical: 11, alignItems: 'center' },
  draftLink: { fontFamily: 'Outfit-SemiBold', fontSize: 13.5, color: '#B6B6C0' },
});
