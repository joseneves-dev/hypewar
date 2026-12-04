import { redirect } from 'next/navigation';

/* /battles has no list of its own — the arena is the home page. */
export default function BattlesIndex() {
  redirect('/');
}
