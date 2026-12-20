<script lang="ts">
  import { PianoKeysIcon } from 'phosphor-svelte';
  import { describeTrigger } from '../../lib/engine/midi';
  import type { MidiTrigger } from '../../lib/engine/types';
  import Button from '../../lib/components/Button.svelte';
  import StatusSlideout from './StatusSlideout.svelte';

  /**
   * The mute pill's slideout, built like the tuner's: a panel floating above the
   * bar, pointing at the pill. It holds the mute's MIDI binding. The mute button
   * stays outside, in the bar, because it has to be reachable without a hover;
   * only its footswitch mapping lives in here, beside the thing it triggers, the
   * way the tuner's does.
   */
  interface Props {
    /** The learned MIDI trigger that toggles the mute, if any. */
    midiBinding: MidiTrigger | undefined;
    midiLearning: boolean;
    onMidiLearnToggle: () => void;
    onMidiClear: () => void;
  }

  let { midiBinding, midiLearning, onMidiLearnToggle, onMidiClear }: Props = $props();
</script>

<StatusSlideout class="w-max max-w-[19rem]">
  <!-- The mute's footswitch, learned here rather than in the MIDI dialog. The
       tools' own switch is the model, down to the wording: the button says what
       to do next rather than what it is, so an unlabelled key icon is not left
       carrying the whole instruction in a tooltip. A mute is the one control a
       player wants under a foot, so the press is honoured wherever it lands:
       nothing on screen gates it. -->
  <div class="flex items-center justify-between gap-3 py-[.1rem] pr-[.1rem] pl-[.35rem]">
    <span class="text-[color:color-mix(in_srgb,var(--color-ink)_80%,transparent)]">Mute</span>
    <Button
      size="sm"
      tone={midiLearning ? 'accent' : 'neutral'}
      learn={midiLearning ? 'armed' : midiBinding ? 'bound' : 'off'}
      aria-pressed={midiLearning}
      aria-label={midiBinding
        ? "Clear the mute's MIDI binding"
        : 'Learn a MIDI trigger for the mute'}
      onclick={() => (midiBinding ? onMidiClear() : onMidiLearnToggle())}
      tip={midiBinding
        ? 'Click to clear the mute’s MIDI trigger'
        : midiLearning
          ? 'Listening — press a switch'
          : 'Click, then press the switch that should mute the output'}
      tipPlacement="top"
    >
      <PianoKeysIcon size={14} weight={midiBinding ? 'fill' : 'regular'} aria-hidden="true" />
      <span role="status"
        >{midiBinding
          ? describeTrigger(midiBinding)
          : midiLearning
            ? 'Press a switch'
            : 'MIDI learn'}</span
      >
    </Button>
  </div>
</StatusSlideout>
