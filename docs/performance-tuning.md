# Performance Tuning

FlowFree should optimize for perceived latency first, then absolute throughput. Low-latency dictation that degrades clearly is better than higher peak quality with unstable interaction.

## Primary latency budget

Instrument and watch these stages:

- audio capture latency
- VAD latency
- ASR latency
- rewrite latency
- insertion latency
- total end-to-end latency

The spec requires these metrics to stay visible in diagnostics.

## Practical tuning order

1. Keep services warm before tuning anything else.
2. Reduce cold-start costs for ASR and rewrite.
3. Keep audio chunking and VAD thresholds stable.
4. Tune ASR model preset for the actual machine.
5. Make rewrite cheaper before making it smarter.
6. Keep insertion fallback immediate and obvious.

## ASR tuning

- Start with the `balanced` preset.
- Use `fast` when first-partial latency matters more than final quality.
- Use `best-quality` only when the machine still delivers acceptable speech-end turnaround.
- Keep model files on a fast local SSD.
- Avoid repeated model reloads between utterances.

## Rewrite tuning

- Default to `safe-cleanup`.
- Run rewrite only on finalized transcript by default.
- Keep live rewrite behind an explicit feature flag.
- If rewrite latency becomes noticeable, allow raw passthrough rather than blocking insertion.

## VAD and segmentation

The shared defaults currently assume short, responsive utterances. Tune these carefully:

- `speechThreshold`
- `silenceThreshold`
- `minSpeechMs`
- `minSilenceMs`
- `preSpeechPadMs`
- `maxUtteranceMs`

Bad VAD tuning causes more user pain than modest model-quality losses because it clips words, splits phrases, or delays finalization.

## Desktop responsiveness

- keep the UI thread free of long-running inference work
- use background service calls for ASR and rewrite
- keep the transcript view cheap to rerender
- avoid excessive logging at `debug` level during latency testing

## Latency tradeoffs

- Lower latency usually means smaller windows, simpler rewrite, and more conservative insertion flow.
- Higher transcript quality may require larger ASR models, which can increase first-partial and finalization time.
- Stronger rewrite often improves polish but increases the risk of meaning drift and user-visible delay.
- Aggressive history/debug persistence helps diagnosis but can add I/O overhead during bursty usage.

Choose defaults that make dictation feel immediate and trustworthy. Let advanced users opt into heavier behavior.

## Suggested measurement routine

1. Warm both services.
2. Run three short push-to-talk utterances.
3. Run one longer paragraph utterance.
4. Compare first partial, final transcript, rewrite, and insertion timing.
5. Change one variable at a time.

