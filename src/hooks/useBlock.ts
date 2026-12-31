import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import connectionService from '@/services/connectionService';
import { useAuthStore } from '@/stores/authStore';

/**
 * Whether you block `userId`, and the ways to change that. Works with or without a
 * connection. Every screen reads the same answer, so a block made in a chat also
 * shows on the profile. It never says that the other person blocks you.
 */
export function useBlock(userId: string | undefined) {
    const qc = useQueryClient();
    const confirm = useConfirm();
    const meId = useAuthStore((s) => (s.user as any)?._id);
    const key = ['block', meId, userId];
    const canBlock = !!userId && !!meId && userId !== meId;

    const { data: isBlocked = false } = useQuery<boolean, Error>({
        queryKey: key,
        queryFn: () => connectionService.hasBlocked(userId!),
        enabled: canBlock,
        staleTime: 30 * 1000,
    });
    const [busy, setBusy] = useState(false);

    /** Changes the block without asking first. Throws if it didn't go through. */
    const setBlocked = async (blocked: boolean) => {
        if (!canBlock || busy) return;
        setBusy(true);
        try {
            await (blocked ? connectionService.blockUserDirect(userId) : connectionService.unblockUser(userId));
            // A check that is still on its way may bring the old answer.
            await qc.cancelQueries({ queryKey: key });
            qc.setQueryData(key, blocked);
        } catch (err) {
            qc.invalidateQueries({ queryKey: key });
            throw err;
        } finally {
            setBusy(false);
        }
    };

    const block = async (name: string) => {
        const sure = await confirm({
            title: `Block ${name}?`,
            body: "They won't be able to connect with or message you.",
            confirmLabel: 'Block',
            destructive: true,
        });
        if (!sure) return;
        await setBlocked(true).catch(() => confirm({ alert: true, title: `Couldn't block ${name}`, body: 'Please try again.' }));
    };

    const unblock = async (name: string) => {
        const sure = await confirm({
            title: `Unblock ${name}?`,
            body: "They'll be able to connect with and message you again.",
            confirmLabel: 'Unblock',
        });
        if (!sure) return;
        await setBlocked(false).catch(() => confirm({ alert: true, title: `Couldn't unblock ${name}`, body: 'Please try again.' }));
    };

    return { isBlocked, canBlock, busy, block, unblock, setBlocked };
}
