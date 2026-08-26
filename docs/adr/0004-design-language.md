# 0004 — Design language: dense, quiet, priority-led

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

The brief names Linear and Stripe as references and explicitly rules out excessive
gradients, oversized buttons, unnecessary animation and dashboards that look
amateur. The audience makes the same argument on its own: a dispatcher has this
open for an entire shift and needs to see a day's work without scrolling, and a
technician reads it one-handed, outdoors, on a cracked phone.

The failure mode to avoid is not ugliness. It is a consumer-app aesthetic — large
type, generous padding, saturated gradients, motion on every state change —
applied to an operations tool, where it means less information per screen and more
visual noise per glance.

## Decision

**Colour.** A near-neutral base with a slight cool cast (`--background:
210 20% 99%` light, `222 26% 9%` dark) and one accent: a deep teal
(`192 84% 24%`), used only for interactive and focused elements. Nothing
decorative is coloured. Semantic colour is limited to `success`, `warning` and
`destructive`, and appears only where state is the message.

Priority gets first-class tokens rather than borrowing the semantic ones, because
priority is a first-class part of the domain: critical red, urgent orange, high
amber, normal slate-blue, low grey — a deliberate warm-to-cool progression, so
relative urgency reads without knowing the scale. Both themes are tuned separately
rather than algorithmically inverted.

**Colour never carries meaning alone.** Every priority appears as colour *plus* a
label *plus* a bar length; every status as colour plus a word. Roughly one man in
twelve cannot separate the red from the amber, and no dispatch decision may depend
on that.

**Type.** Inter Tight for interface text — a narrower face fits more of a customer
name into a table cell than the ubiquitous Inter does — and IBM Plex Mono for
identifiers, timestamps and quantities, so a reference is recognisable as a
reference and columns of figures align. Both are self-hosted at build time: a
technician in a basement with no signal must not be waiting on a font CDN. The
scale adds `text-2xs` (11px, 1rem line height, slight positive tracking) below
Tailwind's `text-sm`, because operations tables need a legible step for secondary
labels and the alternative is 12px text with the tracking of a headline.

**Structure over decoration.** Hairline borders (`--border: 216 18% 89%`) separate
regions instead of drop shadows. Elevation exists in four steps, all subtle, none
coloured, and is reserved for things that genuinely float: popovers, dialogs,
sheets. Radius is one variable, applied consistently.

**Fixed shell dimensions are tokens** (`sidebar: 15.5rem`, `sidebar-rail: 3.5rem`,
`topbar: 3.5rem`, `mobilenav: 4rem`) so the sidebar and every offset that has to
clear it cannot drift apart into a one-pixel seam.

**Motion is limited to three animations:** accordion open, accordion close, and a
skeleton shimmer. The first two are under 200ms; the shimmer is a loading
affordance. There is no page-transition animation, no hover lift, no entrance
stagger. State changes the user caused may animate; nothing else does.

**The signature element is the priority rail:** a four-segment vertical meter whose
filled *length* encodes urgency. Length is legible in peripheral vision, survives
colour blindness, and survives direct sunlight on a scratched screen. It is the one
piece of visual invention in the product, and it earns its place by carrying
information rather than tone.

## Consequences

The result reads as a tool rather than a landing page, which is the intent. It is
also unforgiving of sloppiness: with no gradients or shadows to hide behind,
misalignment and inconsistent spacing are immediately visible. Density demands
discipline about hit targets — interactive rows still meet 44px on touch — and
about contrast, since a quiet palette drifts below AA the moment secondary text is
allowed to get lighter.

Two tokens are the only permitted expression of brand. Anyone wanting a more
expressive product surface later must add a token and justify it, rather than
introduce a one-off colour inside a component.

## Alternatives considered

**shadcn/ui defaults untouched.** Fast and competent, but instantly recognisable
as a default, and its comfortable spacing costs roughly a third of the rows per
screen.

**Colour-coded priority badges only.** The conventional answer. Rejected because
it fails for colour-blind users and in sunlight, and because a badge occupies
horizontal space in a table where a 3px rail occupies none.

**A dark-only "command centre" aesthetic.** Fashionable in dispatch software and
genuinely good in a control room, but wrong for a customer portal and worse in
daylight on a phone. Both themes are supported instead, and light is the default.
