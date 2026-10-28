import {publicCatalogue} from './catalogue.js';
import {apiFetch} from './network.js';
export const GENRES=['Action','Adventure','Comedy','Drama','Fantasy','Horror','Mahou Shoujo','Mecha','Music','Mystery','Psychological','Romance','Sci-Fi','Slice of Life','Sports','Supernatural','Thriller'];
export const DEMOGRAPHICS=['Shounen','Seinen','Shoujo','Josei','Kids'];
export const blank={search:'',format:'',status:'',yearFrom:'',yearTo:'',season:'',sort:'POPULARITY_DESC',genres:[],include:[],exclude:[],demographic:'',score:'',popularity:'',episodes:'',duration:'',source:'',studio:null};
export const safeTag=t=>t&&typeof t.name==='string'&&!t.isAdult&&!/sexual/i.test(t.category||'')&&!/hentai|ecchi|nudity|incest|fanservice|erotic|sexual|sex work|fetish|age gap|teacher.*student|primarily.*child/i.test(t.name);
export function buildDiscover(filters,page=1,ids){
 const vars={page},defs=['$page:Int'],args=['type:ANIME','isAdult:false'];
 function add(name,type,value){if(value!==''&&value!==null&&value!==undefined){vars[name]=value;defs.push(`$${name}:${type}`);args.push(`${name}:$${name}`)}}
 add('search','String',filters.search.trim()||undefined);add('format','MediaFormat',filters.format);add('status','MediaStatus',filters.status);add('season','MediaSeason',filters.season);add('sort','[MediaSort]',[filters.sort||'POPULARITY_DESC']);
 const y1=Number(filters.yearFrom)||null,y2=Number(filters.yearTo)||null;
 if(y1&&y2&&y1>y2)throw Error('The start year must not exceed the end year.');
 if(y1&&y1===y2)add('seasonYear','Int',y1);else{if(y1)add('startDate_greater','FuzzyDateInt',y1*10000+100);if(y2)add('startDate_lesser','FuzzyDateInt',(y2+1)*10000+101)}
 add('genre_in','[String]',filters.genres.length?filters.genres:undefined);add('genre_not_in','[String]',['Ecchi','Hentai']);
 const tags=[...new Set([...filters.include,...(filters.demographic?[filters.demographic]:[])])];add('tag_in','[String]',tags.length?tags:undefined);add('tag_not_in','[String]',filters.exclude.length?filters.exclude:undefined);
 if(filters.score!==''){const score=Number(filters.score);if(!Number.isFinite(score)||score<0||score>10)throw Error('Choose a score from 0 to 10.');add('averageScore_greater','Int',Math.ceil(score*10)-1)}
 if(filters.popularity!==''){const n=Number(filters.popularity);if(!Number.isInteger(n)||n<0)throw Error('Minimum members must be a non-negative whole number.');add('popularity_greater','Int',n-1)}
 const ep={under12:[null,12],'12-24':[11,25],'24-50':[23,51],'51-99':[50,100],'100+':[99,null]}[filters.episodes];if(ep){add('episodes_greater','Int',ep[0]);add('episodes_lesser','Int',ep[1])}
 const duration={under15:[null,15],'15-30':[14,31],over30:[30,null]}[filters.duration];if(duration){add('duration_greater','Int',duration[0]);add('duration_lesser','Int',duration[1])}add('source','MediaSource',filters.source);
 if(ids)add('id_in','[Int]',ids.length?ids:[0]);
 return {query:`query(${defs.join(',')}){Page(page:$page,perPage:24){pageInfo{currentPage hasNextPage total}media(${args.join(',')}){id title{english romaji native}coverImage{large medium}bannerImage description episodes duration format seasonYear averageScore genres status isAdult}}}`,variables:vars};
}
export async function studioIds(id){const r=await apiFetch('/api/discover/studio/'+id);const d=await r.json();if(!r.ok)throw Error(d.error||'Studio catalogue unavailable.');return d.ids}
export async function discover(filters,page){const ids=filters.studio?await studioIds(filters.studio.id):undefined;const {query,variables}=buildDiscover(filters,page,ids);const d=await publicCatalogue(query,variables,{persist:false});if(!d.Page)throw Error('No valid catalogue response. Please retry.');return d.Page}
