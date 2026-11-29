"use client";
import { useState } from 'react';
import type { Article } from '@/features/articles/article-api';
import ArticleCard from '@/features/articles/ArticleCard';
import { filterRemedyArticles } from './remedy-search';
import s from './remedies.module.css';
export default function PublishedRemedySearch({articles}:{articles:Article[]}){
 const [query,setQuery]=useState('');const filtered=filterRemedyArticles(articles,query);
 return <div><label htmlFor="remedy-article-search">Search these published articles</label><input id="remedy-article-search" type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search titles and summaries" maxLength={120} aria-controls="remedy-article-results" className={s.search}/><p role="status" aria-live="polite">{filtered.length} {filtered.length===1?'article':'articles'} shown</p><div id="remedy-article-results" className={s.grid}>{filtered.map(article=><ArticleCard key={article.id} article={article}/>)}</div>{!filtered.length&&<div className={s.state}><h3>No matching articles in this selection</h3><p>Try another word, or clear your search to see the published selection.</p><button type="button" onClick={()=>setQuery('')}>Clear search</button></div>}</div>;
}
