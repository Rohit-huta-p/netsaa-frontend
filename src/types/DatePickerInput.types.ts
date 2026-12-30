export interface DatePickerInputProps {
    label?: string
    subtitle?: string
    value?: Date | string
    onChange: (date: Date) => void
    error?: string
    mode?: "date" | "time" | "datetime"
    minimumDate?: Date
    maximumDate?: Date
    placeholder?: string
    required?: boolean
    /** Typed input only: the day box, for moving focus to it. */
    dayInputRef?: (node: import("react-native").TextInput | null) => void
}
