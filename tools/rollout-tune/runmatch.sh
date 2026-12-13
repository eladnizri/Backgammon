#!/bin/bash
# runmatch.sh A B pairs
for i in 0 1 2 3; do node match.js "$1" "$2" $3 $i 4 > m-$i.out & done; wait
node -e 'let s=0,q=0,n=0;for(let i=0;i<4;i++){const o=JSON.parse(require("fs").readFileSync(`m-${i}.out`));s+=o.sum;q+=o.sq;n+=o.n}const m=s/n,sd=Math.sqrt(q/n-m*m);console.log(`pairs ${n}: A ppg ${m>=0?"+":""}${m.toFixed(4)} ± ${(1.96*sd/Math.sqrt(n)).toFixed(4)}`)'
