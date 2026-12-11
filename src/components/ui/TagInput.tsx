import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, TextInputProps } from 'react-native';
import { X } from 'lucide-react-native';

interface TagInputProps extends TextInputProps {
    value?: string; // Comma separated string
    onChangeTags: (tags: string) => void;
    placeholder?: string;
    error?: string;
}

export const TagInput: React.FC<TagInputProps> = ({
    value = '',
    onChangeTags,
    placeholder,
    error,
    onBlur,
    ...props
}) => {
    const [inputValue, setInputValue] = useState('');
    const tags = value.split(',').map(t => t.trim()).filter(Boolean);

    const handleAddTag = (text: string) => {
        const trimmed = text.trim();
        if (!trimmed) return;

        // Don't add if already exists
        if (tags.some(t => t.toLowerCase() === trimmed.toLowerCase())) {
            setInputValue('');
            return;
        }

        const newTags = [...tags, trimmed];
        onChangeTags(newTags.join(', '));
        setInputValue('');
    };

    const handleRemoveTag = (indexToRemove: number) => {
        const newTags = tags.filter((_, index) => index !== indexToRemove);
        onChangeTags(newTags.join(', '));
    };

    const onChangeText = (text: string) => {
        // Commit on comma ONLY — not space — so multi-word tags like
        // "Classical dance" can be typed. Return and blur also commit.
        if (text.endsWith(',')) {
            const newTag = text.slice(0, -1);
            if (newTag.trim()) {
                handleAddTag(newTag);
            } else {
                setInputValue('');
            }
        } else {
            setInputValue(text);
        }
    };

    const onSubmitEditing = () => {
        handleAddTag(inputValue);
    };

    // Commit a typed-but-unsubmitted tag on blur so moving to the next field
    // or step never silently drops what the user typed. The handler type is
    // derived from TextInputProps so `e` matches RN's own blur-event type.
    const handleBlur: NonNullable<TextInputProps['onBlur']> = (e) => {
        handleAddTag(inputValue);
        onBlur?.(e);
    };

    // Flush a typed-but-unsubmitted tag when the field unmounts — e.g. the gig
    // wizard advances to the next step. The form ScrollView uses
    // keyboardShouldPersistTaps="handled", so tapping "Next" does NOT blur the
    // input and onBlur wouldn't fire; without this the half-typed tag is lost.
    const latest = useRef({ inputValue, tags, onChangeTags });
    latest.current = { inputValue, tags, onChangeTags };
    useEffect(() => () => {
        const { inputValue: v, tags: t, onChangeTags: commit } = latest.current;
        const trimmed = v.trim();
        if (!trimmed) return;
        if (t.some((x) => x.toLowerCase() === trimmed.toLowerCase())) return;
        commit([...t, trimmed].join(', '));
    }, []);

    return (
        <View className="gap-3">
            <View className={`bg-zinc-900/50 border ${error ? 'border-red-500' : 'border-white/10'} rounded-xl py-3 px-3 flex-row flex-wrap items-center gap-2`}>
                {tags.map((tag, index) => (
                    <TouchableOpacity
                        key={`${tag}-${index}`}
                        onPress={() => handleRemoveTag(index)}
                        className="bg-[#FF6B35]/20 border border-[#FF6B35]/30 rounded-full px-3 py-1 flex-row items-center gap-1"
                    >
                        <Text className="text-[#FF6B35] text-xs font-medium">{tag}</Text>
                        <X size={12} color="#FF6B35" />
                    </TouchableOpacity>
                ))}

                <TextInput
                    className="flex-1 min-w-[100px] font-thin text-white p-1 text-sm placeholder-zinc-500 outline-none"
                    style={{ outlineStyle: 'none' } as any}
                    placeholder={tags.length === 0 ? placeholder : ''}
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={inputValue}
                    onChangeText={onChangeText}
                    onSubmitEditing={onSubmitEditing}
                    onBlur={handleBlur}
                    submitBehavior="submit"
                    returnKeyType="done"
                    {...props}
                />
            </View>
            {error && <Text className="text-red-500 text-xs ml-1">{error}</Text>}
        </View>
    );
};
