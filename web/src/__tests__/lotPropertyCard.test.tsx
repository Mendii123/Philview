import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {PropertyCard} from '@/components/PropertyCard';
import type {Property} from '@/components/data/mockData';

const lot:Property={id:'lot-fixture',name:'Test lot',location:'Malolos Heights Estate',type:'Lot Only',status:'Available',price:0,lotArea:96,image:'',description:'',features:[],coordinates:{lat:14.8,lng:120.8}};
describe('lot-only featured card pricing',()=>{
 it('calculates an indicative total from the saved lot area and estate rate',()=>{
  const html=renderToStaticMarkup(<PropertyCard property={lot}/>);
  expect(html).toContain('3,264,000.00');
  expect(html).not.toContain('Price not published');
 });
 it('explains that an area is needed for a legacy unpriced lot',()=>{
  const html=renderToStaticMarkup(<PropertyCard property={{...lot,lotArea:undefined}}/>);
  expect(html).toContain('Lot area not yet listed');
 });
});
