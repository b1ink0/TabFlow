import { defineStore } from 'pinia';
import { ref } from 'vue';
export interface DialogField {
  name: string;
  label: string;
  value?: string;
  options?: Array<{ label: string; value: string; color?: string }>;
  create?: (
    name: string,
    values: Record<string, string>,
  ) => Promise<{ label: string; value: string }>;
  optionsFor?: (
    values: Record<string, string>,
  ) => Array<{ label: string; value: string; color?: string }>;
  dependsOn?: string;
  tagOptions?: string[];
  color?: boolean;
}
interface Dialog {
  title: string;
  description?: string;
  fields: DialogField[];
  values: Record<string, string>;
  confirmLabel: string;
  alternative?: { label: string; values: Record<string, string> };
}
export const useDialog = defineStore('dialog', () => {
  const current = ref<Dialog | null>(null);
  const creating = ref(false),
    error = ref('');
  let resolve: ((result: Record<string, string> | null) => void) | undefined;
  function ask(
    title: string,
    fields: DialogField[] = [],
    description?: string,
    confirmLabel = 'Continue',
    alternative?: Dialog['alternative'],
  ): Promise<Record<string, string> | null> {
    if (current.value) throw new Error('Finish the current dialog first.');
    error.value = '';
    current.value = {
      title,
      description,
      fields,
      values: Object.fromEntries(
        fields.map((f) => [f.name, f.value ?? f.options?.[0]?.value ?? '']),
      ),
      confirmLabel,
      alternative,
    };
    return new Promise((done) => (resolve = done));
  }
  function close(accepted: boolean, alternative = false) {
    if (creating.value) return;
    const value = accepted
      ? { ...current.value?.values, ...(alternative ? current.value?.alternative?.values : {}) }
      : null;
    current.value = null;
    resolve?.(value);
    resolve = undefined;
  }
  async function createOption(field: DialogField, name: string) {
    if (!field.create || !current.value || creating.value) return;
    creating.value = true;
    error.value = '';
    try {
      const option = await field.create(name, current.value.values);
      if (!field.options?.some((entry) => entry.value === option.value))
        field.options?.push(option);
      updateField(field, option.value);
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause);
    } finally {
      creating.value = false;
    }
  }
  function updateField(field: DialogField, value: string) {
    if (!current.value) return;
    current.value.values[field.name] = value;
    for (const dependent of current.value.fields)
      if (dependent.dependsOn === field.name) current.value.values[dependent.name] = '';
  }
  function protectFocus(event: Event) {
    if (current.value) event.preventDefault();
  }
  return { current, ask, close, creating, error, createOption, updateField, protectFocus };
});
