<script lang="ts">
  import menu from './optionsMenu.module.css';
  import { tooltip } from './tooltip.svelte';

  /**
   * A bare on/off switch for a row that already names the setting — the same
   * drawing as the switches in Settings (`optionsMenu.module.css`), so a yes/no
   * setting looks the same wherever it lives instead of as an Off | On pair.
   */
  interface Props {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** Accessible name; the row's visible label says the same. */
    label: string;
    /** What the current state does, shown on hover. */
    tip?: string;
  }

  let { checked, onChange, label, tip }: Props = $props();
</script>

<button
  type="button"
  role="switch"
  class="flex flex-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
  aria-checked={checked}
  aria-label={label}
  onclick={() => onChange(!checked)}
  {@attach tooltip(tip)}><span class={menu.switch} aria-hidden="true"></span></button
>
