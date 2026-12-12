/**
 * TEST AND DEMO FIXTURE ONLY: not a Bible text source. A few verses of the King James Version (John 1:1-14 and Psalm 23) so the Bible screens work
 * end to end before the server's licence-checked import exists. The KJV is in the public domain (outside the United Kingdom, where the Crown's
 * rights in it continue); this sample is short quotation for testing. Words in `added` segments are the KJV's printed italics. The section
 * headings are Harvest's own short labels for the fixture, not part of the KJV.
 */
import type { BibleVerse, VerseSegment } from "../types";

const plain = (text: string): VerseSegment[] => [{ text }];

export const KJV_SAMPLE: Record<string, readonly BibleVerse[]> = {
  "JHN.1": [
    { number: 1, heading: "The Word", segments: plain("In the beginning was the Word, and the Word was with God, and the Word was God.") },
    { number: 2, segments: plain("The same was in the beginning with God.") },
    { number: 3, segments: plain("All things were made by him; and without him was not any thing made that was made.") },
    { number: 4, segments: plain("In him was life; and the life was the light of men.") },
    { number: 5, segments: plain("And the light shineth in darkness; and the darkness comprehended it not.") },
    { number: 6, heading: "The witness of John", segments: plain("There was a man sent from God, whose name was John.") },
    { number: 7, segments: plain("The same came for a witness, to bear witness of the Light, that all men through him might believe.") },
    { number: 8, segments: [{ text: "He was not that Light, but " }, { text: "was sent", added: true }, { text: " to bear witness of that Light." }] },
    { number: 9, segments: plain("That was the true Light, which lighteth every man that cometh into the world.") },
    { number: 10, paragraph: true, segments: plain("He was in the world, and the world was made by him, and the world knew him not.") },
    { number: 11, segments: plain("He came unto his own, and his own received him not.") },
    { number: 12, segments: plain("But as many as received him, to them gave he power to become the sons of God, even to them that believe on his name:") },
    { number: 13, segments: plain("Which were born, not of blood, nor of the will of the flesh, nor of the will of man, but of God.") },
    { number: 14, heading: "The Word made flesh", segments: plain("And the Word was made flesh, and dwelt among us, (and we beheld his glory, the glory as of the only begotten of the Father,) full of grace and truth.") },
  ],
  "PSA.23": [
    { number: 1, heading: "A Psalm of David.", segments: plain("The LORD is my shepherd; I shall not want.") },
    { number: 2, paragraph: true, segments: plain("He maketh me to lie down in green pastures: he leadeth me beside the still waters.") },
    { number: 3, paragraph: true, segments: plain("He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.") },
    { number: 4, paragraph: true, segments: plain("Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.") },
    { number: 5, paragraph: true, segments: plain("Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.") },
    { number: 6, paragraph: true, segments: plain("Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.") },
  ],
};
