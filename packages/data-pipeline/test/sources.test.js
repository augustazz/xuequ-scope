import test from 'node:test'
import assert from 'node:assert/strict'

import {
  extractZoneCandidates,
  htmlToText,
  parseDistrictFilters,
  parseStockListings,
} from '../src/sources.js'

test('htmlToText 去掉脚本样式并保留换行', () => {
  const html = '<div><script>var a=1</script><p>第一行&nbsp;内容</p><p>第二行</p></div>'
  const text = htmlToText(html)
  assert.match(text, /第一行 内容/)
  assert.match(text, /第二行/)
  assert.ok(!text.includes('var a=1'))
})

test('parseDistrictFilters 读取区域 id 映射', () => {
  const html = '<div class="screen"><div data-fname="d" class="fl filter-name"><span><a data-index="0">不限</a></span><span><a data-index="1">玄武区</a></span><span><a data-index="4">鼓楼区</a></span></div></div>'
  assert.deepEqual(parseDistrictFilters(html), { 玄武区: 1, 鼓楼区: 4 })
})

test('parseStockListings 解析小区名、挂牌价、面积、区', () => {
  const block = `
    <div class="lh1 cl li">
      <a target="_blank" href="stock/show/1377815">
        <div class="fl img"><img data-original="x.jpg" alt="东南大学校东住宅区"></div>
        <div class="fl li_info">
          <div class="fs0 title"><div class="ib vlm c333 fs22">东南大学校东住宅区</div></div>
          <div class="fs0 c333 infos"><div>61.5㎡</div><div>二居室</div><div>玄武区-东南大学校东住宅区</div></div>
        </div>
        <div class="fr li_r"><div class="price_num">131</div> 万元</div>
      </a>
    </div>`
  const [item] = parseStockListings(block)
  assert.equal(item.communityName, '东南大学校东住宅区')
  assert.equal(item.listingPriceWan, 131)
  assert.equal(item.areaSqm, 61.5)
  assert.equal(item.district, '玄武区')
  assert.equal(item.priceKind, 'listing')
  assert.equal(item.sourceGrade, 'official')
})

test('parseStockListings 对没有链接的块返回空', () => {
  assert.deepEqual(parseStockListings('<div class="lh1 cl li">无链接</div>'), [])
})

test('extractZoneCandidates 识别学校与范围，过滤政策句子', () => {
  const text = [
    '一、六合区主城小学施教区',
    '广益小学：宁启铁路—建设西路以南，延安北路—延安路以西，长江路以北，招兵河以东。',
    '南京市拉萨路小学施教区范围：龙园西路以东，江东北路以西。',
    '适龄儿童到所属施教区小学提出申请，无需进行网上报名登记。',
  ].join('\n')
  const candidates = extractZoneCandidates(text)
  const names = candidates.map((c) => c.schoolName)
  assert.ok(names.includes('广益小学'))
  assert.ok(names.includes('南京市拉萨路小学'))
  assert.ok(candidates.every((c) => c.confidence === 'candidate'))
  assert.ok(candidates.every((c) => /以东|以西|以南|以北/.test(c.scopeText)))
  const lsl = candidates.find((c) => c.schoolName === '南京市拉萨路小学')
  assert.match(lsl.scopeText, /龙园西路/)
})

test('extractZoneCandidates 对空输入返回空数组', () => {
  assert.deepEqual(extractZoneCandidates(''), [])
  assert.deepEqual(extractZoneCandidates(undefined), [])
})
