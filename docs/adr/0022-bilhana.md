# 0022. The product is called Bilhana

**Accepted, 25 December 2026. Replaces [0017](0017-stillwarm.md)**

## Why a decision was needed

Stillwarm fitted bread from an oven. The service now takes all food, and the name was hard to say in Arabic. The owner chose **Bilhana**, بالهنا in Arabic, which is what people say to someone who is about to eat.

## Decision

People read Bilhana on English screens and بالهنا on Arabic ones: in the website, the web app, the page titles, the README and the current documents. The name is written once, as `NAME` in `packages/ui/src/strings.ts`.

The names that only machines read stay, as before: the repository, the packages, the containers, the database logins, the Swift project and its bundle id, the files of a release and the settings that start with `FRD_`. The address of the live demo stays too.

The name on the iPhone's home screen changes with the new iPhone screens. Records from before today keep the name that was in use then.

## Still open

Nobody has checked whether the name is free to use: no trademark, company name, domain or app store search was done. Do that before anything goes public.
