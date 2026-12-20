<script lang="ts">
  /**
   * The output limiter at work: shown beside the OUT meter only while it is
   * pulling the level down (held for a second, so it can be read), with how far.
   * Nothing to click — it is a sign the chain is running hot into the ceiling,
   * which auto level or the OUT fader is the answer to.
   */
  interface Props {
    reductionDb: number;
  }

  let { reductionDb }: Props = $props();
</script>

<span
  class="flex-none rounded-[.2rem] border border-hot px-[.35rem] py-[.1rem] font-mono text-[calc(var(--footer-font-size)*.82)] leading-normal font-bold tracking-[.03em] text-hot [background:color-mix(in_srgb,var(--color-hot)_12%,transparent)]"
  title="The output limiter is holding the level under −1 dBFS"
  role="status">LIMIT {reductionDb.toFixed(1).replace('-', '−')}</span
>
