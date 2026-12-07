'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {simulate}=require('./demo.cjs');
const files={'/':['console.html','text/html'],'/evidence.json':['evidence.json','application/json']};
const server=http.createServer((request,response)=>{
 const item=files[request.url];
 response.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'");
 response.setHeader('X-Content-Type-Options','nosniff');
 if(request.method!=='GET'){response.writeHead(405).end();return;}
 if(request.url==='/demo.json'){response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(simulate()));return;}
 if(!Object.hasOwn(files,request.url)){response.writeHead(404).end();return;}
 response.writeHead(200,{'Content-Type':item[1]+'; charset=utf-8'}).end(fs.readFileSync(path.join(__dirname,item[0])));
});
if(require.main===module)server.listen(Number(process.env.PORT||8787),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
module.exports=server;