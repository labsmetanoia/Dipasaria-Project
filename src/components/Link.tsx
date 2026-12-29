// next/link with background pre-loading switched off. By default Next.js pre-loads every link that scrolls into view;
// every page here is rendered on the server, so one visit to the shop page made about 30 extra server calls (measured
// December 2026), which is what used up the free hosting allowance. A link now loads when it is clicked.
// Use this instead of "next/link" everywhere (eslint enforces it); pass prefetch to opt a single link back in.
import NextLink from "next/link";
import type { ComponentProps } from "react";

export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
