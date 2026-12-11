import {showLastPageOnIndex} from './last_page.js';
import {rootURL} from './core_v12.js';
const a=document.createElement('a');a.className='kr-launch';a.textContent='復習・メモ管理';a.href=new URL('pages/review.html',rootURL);document.body.append(a);
if(document.getElementById('grid')&&document.querySelector('.siteVersion')) showLastPageOnIndex(document.querySelector('header'));
