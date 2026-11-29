import type { Article } from '@/features/articles/article-api';
/** Search only the public selection supplied by the authorized published feed. */
export function filterRemedyArticles(articles: Article[], query: string): Article[] {
 const words=query.normalize('NFKC').trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
 return articles.filter(article=>{const content=[article.title,article.excerpt??''].join(' ').normalize('NFKC').toLocaleLowerCase();return words.every(word=>content.includes(word));});
}
