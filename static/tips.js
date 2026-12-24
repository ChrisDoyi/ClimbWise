// Tip of the day on Home: one video a day from the Paradigm Climbing channel on YouTube (youtube.com/@paradigmclimbing).
// [video id, what it is about, minutes; 0 for a YouTube Short]. Each was checked with YouTube's oEmbed on 2026-12-24:
// it exists and belongs to that channel. Add more anywhere; the list starts again when it runs out.
const TIPS=[
  ['CT6ghQRS_Ls','Stop barn doors',0],
  ['RZoWFlUXVbw','Anchor yourself with tension',5],
  ['ddGqAWTSzgk','The inside flag',0],
  ['P1LnRNAtM8k','Why climbers stay on a plateau',23],
  ['LpySH13nA0g','Stand on sloping footholds',0],
  ['bex5jR5BORQ','Body tension on steep walls',11],
  ['JFDpEDlFBmQ','Warm up with a mobility routine',0],
  ['62G71IN1V3s','Techniques strong boulderers use',33],
  ['0aVeaq_IZNk','Breathe to hold tension',0],
  ['Veppe-SARoc','Use all of your finger strength',10],
  ['6Of3y4kJrHY','Pick climbs that pay you back',0],
  ['rTPoeoNbaF8','Move better before you get stronger',26],
  ['a9icYOCBOa0','Clamp a hold with your legs',0],
  ['y8WH4LJ03hY','Make up better boulders',20],
  ['NkLjiVT1f0I','Why attempt 10 can feel easier',0],
  ['D_KisBae-Ps',"A coach fixes a V8 climber's technique",27],
  ['ly6U9jenqZo','Come back out of an inside flag',0],
  ['DEoUtCRrrGY','How V13 climbers keep tension',21],
  ['OOKMWTgbovU','Train your fingers, or just test them?',0],
  ['TQITwE3kyHA','Climbing movement class',30],
  ['YZ_7B2-nhkA','Train what holds you back',0],
  ['mN6cKCSe9Ec','Be strongest for a big trip',13],
  ['vWTB3p8fCwk','Grip tricks for stronger fingers',0],
  ['Or4194GlOZ0','The odd move called a Lemay',0],
  ['EUAiiXK-8iw','A quick finger strength gain',7],
  ['YghT9-_mv7o','Stop copying the pros',0],
  ['enu9Wp_SqiM','How capacity sets your progress',0],
];
function tipOfTheDay(now=new Date()){
  const day=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/864e5, [id,title,minutes]=TIPS[day%TIPS.length];
  return {title,minutes,url:minutes?`https://www.youtube.com/watch?v=${id}`:`https://www.youtube.com/shorts/${id}`};
}
if(typeof module!=='undefined') module.exports={TIPS,tipOfTheDay};
