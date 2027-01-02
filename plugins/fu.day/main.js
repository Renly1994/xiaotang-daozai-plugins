// 岛仔离线农历及节气数据，1901–2100；源自 Daozai 的 MIT 授权 lunar_calendar.rs。
// https://github.com/Renly1994/xiaotang-daozai/blob/main/src/lunar_calendar.rs
// https://github.com/6tail/lunar-javascript/tree/5c92e62c904ba5cc0b62f032796aeef433702268
// MIT License
//
// Copyright (c) 2026 小唐的Token and Daozai contributors
// Copyright (c) 2018 6tail
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

const YEARS = [
  [30,8,"0100101101101","062004190621052006210622072308230823092408230722"], // 1900
  [49,0,"010010101110","062104190621052106220622082308240824092408230822"], // 1901
  [38,0,"101001010111","062105190621062106220722082408240824092408230823"], // 1902
  [28,5,"0101001001101","062105200722062107220722082409240924092408230823"], // 1903
  [46,0,"110100100110","072105200621052006210622072308230823092408230722"], // 1904
  [34,0,"110110010101","062104190621052106220622082308240824092408230822"], // 1905
  [24,4,"0110101010101","062105190621062106220622082408240824092408230823"], // 1906
  [43,0,"010101101010","062105200722062107220722082409240924092408230823"], // 1907
  [32,0,"100110101101","072105200621052006210622072308230823092408230722"], // 1908
  [21,2,"0100101011101","062104190621052106220622082308240824092408230822"], // 1909
  [40,0,"010010101110","062105190621062106220622082408240824092408230823"], // 1910
  [29,6,"1010010011011","062105200722062107220722082409240924092408230823"], // 1911
  [48,0,"101001001101","072105200621052006210622072308230823092408220722"], // 1912
  [36,0,"110100100101","062004190621052106220622082308240823092408230822"], // 1913
  [25,5,"1101010100101","062104190621052106220622082408240824092408230823"], // 1914
  [44,0,"101101010100","062105200622062106220722082408240924092408230823"], // 1915
  [33,0,"110101101010","062105200621052006210622072308230823082408220722"], // 1916
  [22,2,"1001011011010","062004190621052106210622082308240823092408230822"], // 1917
  [41,0,"100101011011","062104190621052106220622082408240824092408230822"], // 1918
  [31,7,"0100100110111","062105200622062106220722082408240924092408230823"], // 1919
  [50,0,"010010010111","062105200621052006210622072308230823082408220722"], // 1920
  [38,0,"101001001011","062004190621052006210622082308240823092408230722"], // 1921
  [27,5,"1011001001011","062104190621052106220622082408240824092408230822"], // 1922
  [46,0,"011010100101","062105190621062106220722082408240924092408230823"], // 1923
  [35,0,"011011010100","062105200621052006210622072308230823082408220722"], // 1924
  [23,4,"1010110110101","062004190621052006210622082308240823092408230722"], // 1925
  [43,0,"001010110110","062104190621052106220622082308240824092408230822"], // 1926
  [32,0,"100101010111","062105190621062106220722082408240924092408230823"], // 1927
  [22,2,"0100100101111","062105200621052006210622072308230823082307220722"], // 1928
  [40,0,"010010010111","062004190621052006210622072308230823092408230722"], // 1929
  [29,6,"0110010010110","062104190621052106220622082308240824092408230822"], // 1930
  [47,0,"110101001010","062105190621062106220722082408240824092408230823"], // 1931
  [36,0,"111010100101","062105200621052006210621072308230823082307220722"], // 1932
  [25,5,"0110110101001","062004190621052006210622072308230823092408230722"], // 1933
  [44,0,"010110101101","062104190621052106220622082308240824092408230822"], // 1934
  [34,0,"001010110110","062105190621062106220622082408240824092408230823"], // 1935
  [23,3,"1001001101110","062105200621052006210621072308230823082307220722"], // 1936
  [41,0,"100100101110","062004190621052006210622072308230823092408230722"], // 1937
  [30,7,"1100100101101","062104190621052106220622082308240824092408230822"], // 1938
  [49,0,"110010010101","062105190621062106220622082408240824092408230823"], // 1939
  [38,0,"110101001010","062105200621052006210621072308230823082307220722"], // 1940
  [26,6,"1101101001010","062004190621052006210622072308230823092408230722"], // 1941
  [45,0,"101101010101","062104190621052106220622082308240824092408230822"], // 1942
  [35,0,"010101101010","062105190621062106220622082408240824092408230823"], // 1943
  [24,4,"1010101011011","062105200621052005210621072308230823082307220722"], // 1944
  [43,0,"001001011101","062004190621052006210622072308230823082408220722"], // 1945
  [32,0,"100100101101","062004190621052106220622082308240823092408230822"], // 1946
  [21,2,"1100100101011","062104190621052106220622082408240824092408230823"], // 1947
  [40,0,"101010010101","062105200521052005210621072307230823082307220722"], // 1948
  [28,7,"1011010010101","052004190621052006210622072308230823082408220722"], // 1949
  [47,0,"011011001010","062004190621052006210622082308240823092408230822"], // 1950
  [36,0,"101101010101","062104190621052106220622082408240824092408230823"], // 1951
  [26,5,"0101010110101","062105200521052005210621072307230823082307220722"], // 1952
  [44,0,"010011011010","052004190621052006210622072308230823082408220722"], // 1953
  [33,0,"101001011011","062004190621052006210622082308240823092408230722"], // 1954
  [23,3,"0101001010111","062104190621052106220622082308240824092408230822"], // 1955
  [42,0,"010100101011","062105200520052005210621072307230823082307220722"], // 1956
  [30,8,"1010100101010","052004190621052006210622072308230823082408220722"], // 1957
  [48,0,"111010010101","062004190621052006210622072308230823092408230722"], // 1958
  [38,0,"011010101010","062104190621052106220622082308240824092408230822"], // 1959
  [27,6,"1010110101010","062105190520052005210621072307230723082307220722"], // 1960
  [45,0,"101010110101","052004190621052006210621072308230823082307220722"], // 1961
  [35,0,"010010110110","062004190621052006210622072308230823092408230722"], // 1962
  [24,4,"1010010101110","062104190621052106220622082308240824092408230822"], // 1963
  [43,0,"101001010111","062105190520052005210621072307230723082307220722"], // 1964
  [32,0,"010100100110","052004190621052006210621072308230823082307220722"], // 1965
  [20,3,"1110100100110","062004190621052006210622072308230823092408230722"], // 1966
  [39,0,"110110010101","062104190621052106220622082308240824092408230822"], // 1967
  [29,7,"0101101010101","062105190520052005210521072307230723082307220722"], // 1968
  [47,0,"010101101010","052004190621052006210621072308230823082307220722"], // 1969
  [36,0,"100101101101","062004190621052006210622072308230823092408230722"], // 1970
  [26,5,"0100101011101","062104190621052106220622082308240824092408230822"], // 1971
  [45,0,"010010101101","062105190520052005210521072307230723082307220722"], // 1972
  [33,0,"101001001101","052004190621052005210621072308230823082307220722"], // 1973
  [22,4,"1101001001101","062004190621052006210622072308230823092408230722"], // 1974
  [41,0,"110100100101","062104190621052106220622082308240823092408230822"], // 1975
  [30,8,"1101010100101","062105190520042005210521072307230723082307220722"], // 1976
  [48,0,"101101010100","052004190621052005210621072307230823082307220722"], // 1977
  [37,0,"101101101010","062004190621052006210622072308230823082408230722"], // 1978
  [27,6,"1001011011010","062004190621052106210622082308240823092408230822"], // 1979
  [46,0,"100101011011","062105190520042005210521072307230723082307220722"], // 1980
  [35,0,"010010011011","052004190621052005210621072307230823082307220722"], // 1981
  [24,4,"1010010010111","062004190621052006210622072308230823082408220722"], // 1982
  [43,0,"101001001011","062004190621052006210622082308240823092408230822"], // 1983
  [32,10,"1011001001011","062104190520042005210521072207230723082307220722"], // 1984
  [50,0,"011010100101","052004190521052005210621072307230823082307220722"], // 1985
  [39,0,"011011010100","052004190621052006210622072308230823082408220722"], // 1986
  [28,6,"1010110110100","062004190621052006210622072308240823092408230722"], // 1987
  [47,0,"101010110110","062104190520042005210521072207230723082307220721"], // 1988
  [36,0,"100101010111","052004190520052005210621072307230723082307220722"], // 1989
  [26,5,"0100100101111","052004190621052006210621072308230823082408220722"], // 1990
  [45,0,"010010010111","062004190621052006210622072308230823092408230722"], // 1991
  [34,0,"011001001011","062104190520042005210521072207230723082307220721"], // 1992
  [22,3,"0110101001010","052004180520052005210621072307230723082307220722"], // 1993
  [40,0,"111010100101","052004190621052006210621072308230823082307220722"], // 1994
  [30,8,"0110101100101","062004190621052006210622072308230823092408230722"], // 1995
  [49,0,"010110101100","062104190520042005210521072207230723082307220721"], // 1996
  [37,0,"101010110110","052004180520052005210521072307230723082307220722"], // 1997
  [27,5,"1001001101101","052004190621052006210621072308230823082307220722"], // 1998
  [46,0,"100100101110","062004190621052006210622072308230823092408230722"], // 1999
  [35,0,"110010010110","062104190520042005210521072207230723082307220721"], // 2000
  [23,4,"1101010010101","052004180520052005210521072307230723082307220722"], // 2001
  [42,0,"110101001010","052004190621052006210621072308230823082307220722"], // 2002
  [31,0,"110110100101","062004190621052006210622072308230823092408230722"], // 2003
  [21,2,"0101101010101","062104190520042005210521072207230723082307220721"], // 2004
  [39,0,"010101101010","052004180520052005210521072307230723082307220722"], // 2005
  [28,7,"1010101011011","052004190621052005210621072307230823082307220722"], // 2006
  [48,0,"001001011101","062004190621052006210622072308230823092408230722"], // 2007
  [37,0,"100100101101","062104190520042005210521072207230722082307220721"], // 2008
  [25,5,"1100100101011","052004180520042005210521072307230723082307220722"], // 2009
  [44,0,"101010010101","052004190621052005210621072307230823082307220722"], // 2010
  [33,0,"101101001010","062004190621052006210622072308230823082408230722"], // 2011
  [22,4,"1011010101010","062104190520042005200521072207230722082307220721"], // 2012
  [40,0,"101011010101","052004180520042005210521072207230723082307220722"], // 2013
  [30,9,"0101010110101","052004190621052005210621072307230823082307220722"], // 2014
  [49,0,"010010111010","062004190621052006210622072308230823082408220722"], // 2015
  [38,0,"101001011011","062004190520041905200521072207230722082307220721"], // 2016
  [27,6,"0101001010111","052003180520042005210521072207230723082307220722"], // 2017
  [46,0,"010100101011","052004190521052005210621072307230823082307220722"], // 2018
  [35,0,"101010010011","052004190621052006210621072308230823082408220722"], // 2019
  [24,4,"0111010010101","062004190520041905200521062207220722082307220721"], // 2020
  [42,0,"011010101010","052003180520042005210521072207230723082307220721"], // 2021
  [31,0,"101011010101","052004190520052005210621072307230723082307220722"], // 2022
  [21,2,"0100110110101","052004190621052006210621072308230823082408220722"], // 2023
  [40,0,"010010110110","062004190520041905200521062207220722082307220621"], // 2024
  [28,6,"1010010101110","052003180520042005210521072207230723082307220721"], // 2025
  [47,0,"101001001110","052004180520052005210521072307230723082307220722"], // 2026
  [36,0,"110100100110","052004190621052006210621072308230823082307220722"], // 2027
  [25,5,"1110100100110","062004190520041905200521062207220722082307220621"], // 2028
  [43,0,"110101010011","052003180520042005210521072207230723082307220721"], // 2029
  [33,0,"010110101010","052004180520052005210521072307230723082307220722"], // 2030
  [22,3,"0110101101010","052004190621052006210621072308230823082307220722"], // 2031
  [41,0,"100101101101","062004190520041905200521062207220722082307220621"], // 2032
  [30,11,"0100101011101","052003180520042005210521072207230723082307220721"], // 2033
  [49,0,"010010101101","052004180520052005210521072307230723082307220722"], // 2034
  [38,0,"101001001101","052004190621052005210621072307230823082307220722"], // 2035
  [27,6,"1101001001011","062004190520041905200521062207220722082307220621"], // 2036
  [45,0,"110100100101","052003180520042005210521072207230723082307220721"], // 2037
  [34,0,"110101010010","052004180520052005210521072307230723082307220722"], // 2038
  [23,5,"1101101010100","052004190621052005210621072307230823082307220722"], // 2039
  [42,0,"101101011010","062004190520041905200521062207220722082307220621"], // 2040
  [31,0,"010101101101","052003180520042005200521072207230722082307220721"], // 2041
  [21,2,"0100101011011","052004180520042005210521072307230723082307220722"], // 2042
  [40,0,"010010011011","052004190621052005210621072307230823082307220722"], // 2043
  [29,7,"1010010010111","062004190520041905200521062207220722072307220621"], // 2044
  [47,0,"101001001011","052003180520041905200521072207230722082307220721"], // 2045
  [36,0,"101010100101","052004180520042005210521072207230723082307220722"], // 2046
  [25,5,"1011010100101","052004190621052005210621072307230823082307220722"], // 2047
  [44,0,"011011010010","062004190520041905200520062207220722072307210621"], // 2048
  [32,0,"101011011010","051903180520041905200521062207220722082307220721"], // 2049
  [22,3,"0101010110110","052003180520042005210521072207230723082307220722"], // 2050
  [41,0,"100100110111","052004190520052005210621072307230723082307220722"], // 2051
  [31,8,"0100100101111","052004190520041905200520062207220722072307210621"], // 2052
  [49,0,"010010010111","051903180520041905200521062207220722082307220721"], // 2053
  [38,0,"011001001011","052003180520042005210521072207230723082307220722"], // 2054
  [27,6,"0110101001010","052004190520052005210521072307230723082307220722"], // 2055
  [45,0,"111010100101","052004190520041905200520062207220722072307210621"], // 2056
  [34,0,"011010110010","051903180520041905200521062207220722082307220621"], // 2057
  [23,4,"1010101101100","052003180520042005210521072207230723082307220721"], // 2058
  [42,0,"101010101110","052004190520052005210521072307230723082307220722"], // 2059
  [32,0,"100100101110","052004190520041905200520062207220722072206210621"], // 2060
  [20,3,"1100100101110","051903180520041905200521062207220722082307220621"], // 2061
  [39,0,"110010010110","052003180520042005210521072207230723082307220721"], // 2062
  [28,7,"1101010010101","052004180520052005210521072307230723082307220722"], // 2063
  [47,0,"110101001010","052004190520041905200520062207220722072206210621"], // 2064
  [35,0,"110110100101","051903180520041905200521062207220722082307220621"], // 2065
  [25,5,"0101101010101","052003180520042005210521072207230723082307220721"], // 2066
  [44,0,"010101101010","052004180520052005210521072307230723082307220722"], // 2067
  [33,0,"101001101101","052004190520041904200520062206220722072206210621"], // 2068
  [22,4,"0101001011101","051903180520041905200521062207220722082307220621"], // 2069
  [41,0,"010100101101","052003180520042005200521072207230722082307220721"], // 2070
  [30,8,"1010100101011","052004180520052005210521072307230723082307220722"], // 2071
  [49,0,"101010010101","052004190520041904200520062206220722072206210621"], // 2072
  [37,0,"101101001010","051903180520041905200521062207220722072307220621"], // 2073
  [26,6,"1011010101010","052003180520042005200521072207230722082307220721"], // 2074
  [45,0,"101011010101","052004180520042005210521072207230723082307220722"], // 2075
  [35,0,"010101011010","052004190520041904200520062206220722072206210621"], // 2076
  [23,4,"1010010111010","051903180520041905200521062207220722072307220621"], // 2077
  [42,0,"101001011011","052003180520041905200521062207230722082307220721"], // 2078
  [32,0,"010100101011","052004180520042005210521072207230723082307220722"], // 2079
  [21,3,"1010100100111","052004190520041904200520062206220722072206210621"], // 2080
  [39,0,"011010010011","051903180520041905200520062207220722072307210621"], // 2081
  [28,7,"0111001010011","052003180520041905200521062207220722082307220721"], // 2082
  [47,0,"011010101010","052003180520042005210521072207230723082307220722"], // 2083
  [36,0,"101011010101","052004190419041904200520062206220622072206210621"], // 2084
  [25,5,"0100110110101","041903180520041905200520062207220722072307210621"], // 2085
  [44,0,"010010110110","051903180520041905200521062207220722082307220721"], // 2086
  [33,0,"101001010111","052003180520042005210521072207230723082307220722"], // 2087
  [23,4,"0101001001110","052004190419041904200420062206220622072206210621"], // 2088
  [40,0,"110100010110","041903180520041905200520062207220722072307210621"], // 2089
  [29,8,"1110100100110","051903180520041905200521062207220722082307220621"], // 2090
  [48,0,"110101010010","052003180520042005210521072207230723082307220721"], // 2091
  [37,0,"110110101010","052004190419041904200420062206220622072206210621"], // 2092
  [26,6,"0110101101010","041903180520041905200520062207220722072206210621"], // 2093
  [45,0,"010101101101","051903180520041905200521062207220722082307220621"], // 2094
  [35,0,"010010101110","052003180520042005210521072207230723082307220721"], // 2095
  [24,4,"1010010011101","052004180419041904200420062206220622072206210621"], // 2096
  [42,0,"101000101101","041903180520041905200520062206220722072206210621"], // 2097
  [31,0,"110100010101","051903180520041905200521062207220722082307220621"], // 2098
  [20,2,"1101100100101","052003180520042005210521072207230723082307220721"], // 2099
  [39,0,"110101010010","052004180520052005210521072307230723082307220722"], // 2100
];

// 全部日期均用 UTC 的公历日计算，避开本机 DST、时差和跨午夜的问题。
const DAY=86400000,MIN=1901,MAX=2100;
const WEEK="日一二三四五六",LM="正 二 三 四 五 六 七 八 九 十 冬 腊".split(" ");
const LD="初一 初二 初三 初四 初五 初六 初七 初八 初九 初十 十一 十二 十三 十四 十五 十六 十七 十八 十九 二十 廿一 廿二 廿三 廿四 廿五 廿六 廿七 廿八 廿九 三十".split(" ");
const TERMS="小寒 大寒 立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至".split(" ");
const PALETTE={red:"#FF6969",orange:"#FFAB64",yellow:"#EBC253",green:"#30D158",teal:"#64D2C8",blue:"#65B9ED",purple:"#B298FF",pink:"#F29BC2"};
const WEEKEND_PALETTE={red:"#FF747A",orange:"#FFB04D",yellow:"#FFD44F",green:"#4DE37C",teal:"#48E0D6",blue:"#42B9FF",purple:"#B99AFF",pink:"#FF8FBD"};
const FEST={"01-01":"元旦","02-14":"情人节","03-08":"妇女节","03-12":"植树节","05-01":"劳动节","05-04":"青年节","06-01":"儿童节","07-01":"建党节","08-01":"建军节","09-10":"教师节","10-01":"国庆节","12-24":"平安夜","12-25":"圣诞节"};
const LFEST={"1-1":"春节","1-15":"元宵节","2-2":"龙抬头","5-5":"端午节","7-7":"七夕","7-15":"中元节","8-15":"中秋节","9-9":"重阳节","12-8":"腊八节"};
// 国务院办公厅 2026、2027 年放假安排；其它年份只显示节日/节气，不猜测实际调休。
// https://www.beijing.gov.cn/zhengce/zhengcefagui/202511/t20251104_4258873.html
// https://big5.www.gov.cn/gate/big5/www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm
const HOLIDAYS={
  2026:[["01-01","01-03","元旦"],["02-15","02-23","春节"],["04-04","04-06","清明"],["05-01","05-05","劳动节"],["06-19","06-21","端午节"],["09-25","09-27","中秋节"],["10-01","10-07","国庆节"]],
  2027:[["01-01","01-03","元旦"],["02-05","02-13","春节"],["04-03","04-05","清明"],["05-01","05-05","劳动节"],["06-09","06-09","端午节"],["09-15","09-15","中秋节"],["10-01","10-07","国庆节"]]
};
const WORK={2026:["01-04","02-14","02-28","05-09","09-20","10-10"],2027:["01-31","02-14","05-08","09-26","10-09"]};
const date=(y,m,d)=>new Date(Date.UTC(y,m,d)), iso=d=>d.toISOString().slice(0,10);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), yes=v=>v!==false&&v!=="false";
function clean(v,n=40){return Array.from(String(v??"").replace(/[\x00-\x1f\x7f-\x9f]/g," ").trim()).slice(0,n).join("");}
function validDay(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v||""))return null;const d=new Date(v+"T00:00:00Z");return Number.isFinite(+d)&&iso(d)===v&&d.getUTCFullYear()>=MIN&&d.getUTCFullYear()<=MAX?d:null;}
function todayDate(i){const d=validDay(i.today);if(d)return d;const now=Number.isFinite(i.now)?i.now:Date.now(),off=Number(i.tz?.offset_minutes)||0;const local=new Date(now+off*60000);return date(clamp(local.getUTCFullYear(),MIN,MAX),local.getUTCMonth(),local.getUTCDate());}
function lunar(d){
  const y=d.getUTCFullYear(),m=d.getUTCMonth(),day=d.getUTCDate();
  if(y<MIN||y>MAX)return null;
  const row=YEARS[y-1900],start=+date(y,0,1)+row[0]*DAY;
  const prev=+d<start, r=prev?YEARS[y-1901]:row,year=prev?y-1:y;
  let remain=Math.round((+d-(+date(year,0,1)+r[0]*DAY))/DAY);
  let term="";
  for(let i=m*2;i<m*2+2;i++)if(Number(row[3].slice(2*i,2*i+2))===day)term=TERMS[i];
  for(let i=0;i<r[2].length;i++){
    const len=29+Number(r[2][i]), leap=r[1]>0&&i===r[1],month=i+1-(r[1]>0&&i>=r[1]?1:0);
    if(remain<len&&remain>=0){
      const ld=remain+1,mon=(leap?"闰":"")+LM[month-1]+"月";
      return {month,day:ld,leap,monthLabel:mon,full:mon+LD[ld-1],short:ld===1?mon:LD[ld-1],term,eve:i===r[2].length-1&&ld===len};
    }
    remain-=len;
  }
  return null;
}
function parseEvents(s){
  let data=[];try{data=JSON.parse(s.events||"[]");}catch{}
  return Array.isArray(data)?data.slice(0,20).map(v=>({name:clean(v?.name,24),date:validDay(v?.date)?v.date:"",yearly:v?.yearly===true||v?.yearly==="true"})).filter(v=>v.name&&v.date):[];
}
function dayInfo(d,s,events){
  const key=iso(d),y=d.getUTCFullYear(),md=key.slice(5),l=lunar(d),festival=yes(s.fest)?(l&&!l.leap?(l.eve?"除夕":LFEST[l.month+"-"+l.day]||FEST[md]):FEST[md])||"":"";
  const term=l&&yes(s.terms)?l.term:"";
  const range=yes(s.official)?HOLIDAYS[y]?.find(a=>md>=a[0]&&md<=a[1]):null;
  const work=yes(s.official)&&!!WORK[y]?.includes(md);
  const names=events.filter(e=>e.yearly?e.date.slice(5)===md:e.date===key).map(e=>e.name);
  const short=festival||term||(names.length?names[0]:"")||(l&&yes(s.lunar)?l.short:"");
  const full=[l&&yes(s.lunar)?l.full:"",festival,term,range?range[2]+"假期":work?"补班日":"",...names].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i);
  return {short,full,festival,term,rest:!!range,work,names,l};
}
function width(t,size){return Array.from(String(t)).reduce((a,c)=>a+(/[\x20-\x7e]/.test(c)?0.58:1)*size,0);}
function fit(t,max,size){let o="";const cs=Array.from(t);for(let i=0;i<cs.length;i++){if(width(o+cs[i]+(i<cs.length-1?"…":""),size)>max)return o+"…";o+=cs[i];}return o;}
function rgb(h){const n=parseInt(h.slice(1),16);return [(n>>16)&255,(n>>8)&255,n&255];}
function luminance(h){return rgb(h).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[0.2126,0.7152,0.0722][i],0);}
function blend(a,b,t){const x=rgb(a),y=rgb(b);return "#"+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,"0")).join("").toUpperCase();}
function paletteColor(raw,palette){
  try{const p=JSON.parse(raw||"[]");if(p[0]&&Object.prototype.hasOwnProperty.call(palette,p[0].color))return palette[p[0].color];}catch{}
  return palette.blue;
}
function contrast(a,b){return (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);}
function readable(color,bg,light,min=4.5){
  for(let i=0;i<14&&contrast(color,bg)<min;i++)color=blend(color,light?"#17191D":"#FFFFFF",.19);
  return color;
}
function theme(s){
  const light=s.theme==="light",auto=s.theme==="auto",bg=light?"#F7F8FA":"#171A20";
  const accent=paletteColor(s.theme_palette,PALETTE),rawWeekend=paletteColor(s.weekend_palette,WEEKEND_PALETTE);
  // 两套色卡相互独立：今天高亮/已选边框用主题色，周末文字用独立颜色。
  const tint=readable(accent,bg,light),weekend=readable(rawWeekend,bg,light,5.0);
  const weekendSub=readable(blend(weekend,bg,light ? .13 : .19),bg,light,4.5);
  const ink=contrast(accent,"#FFFFFF")>=contrast(accent,"#101216")?"#FFFFFF":"#101216";
  // auto 模式不能从脚本获知宿主实际皮肤色值：文字和底板成对使用宿主令牌；
  // 独立周末色、补班/假期标记使用固定闭合色块与高对比文字，不依赖皮肤底色。
  const weekendChip=blend(rawWeekend,"#FFFFFF",.12);
  const weekendInk=contrast(weekendChip,"#FFFFFF")>=contrast(weekendChip,"#101216")?"#FFFFFF":"#101216";
  return {auto,bg:auto?"$card":bg,fg:auto?"$text":light?"#20232A":"#F8FAFD",
    header:auto?"$text":light?"#343B47":"#E3E9F1",
    mut:auto?"$text":light?"#5B6270":"#C6CEDA",dim:auto?"$text":light?"#89919D":"#8E98A8",
    adjacentFg:auto?"$muted":light?"#BCC3CE":"#505968",
    adjacentSub:auto?"$muted":light?"#D0D5DD":"#3E4652",
    adjacentFgOpacity:auto ? .45 : 1,adjacentSubOpacity:auto ? .28 : 1,
    track:auto?"$track":light?"#DCE0E6":"#39404A",chip:auto?"$track":light?"#E9EDF2":"#272D36",
    outline:auto?"$track":light?"#D8DCE3":"#2C333D",accent,tint,ink,weekend,weekendSub,weekendChip,weekendInk,
    red:light?"#AF303A":"#FF9495",work:light?"#86520C":"#F3C77D"};
}
function normalize(i,l){
  const old=i.storage||{},t=iso(l),year=l.getUTCFullYear(),month=l.getUTCMonth();
  let y=Number(old.y),m=Number(old.m),sel=validDay(old.sel),mode=["days","years","months"].includes(old.mode)?old.mode:"days";
  let follow=old.follow===true||!sel, detailSelected=old.detailSelected===true;
  if(!Number.isInteger(y)||y<MIN||y>MAX||!Number.isInteger(m)||m<0||m>11){y=year;m=month;sel=l;follow=true;mode="days";}
  if(follow||!sel){y=year;m=month;sel=l;mode="days";detailSelected=false;}
  else if(sel.getUTCFullYear()!==y||sel.getUTCMonth()!==m){sel=date(y,m,1);detailSelected=false;}
  let base=Number.isInteger(old.base)?clamp(old.base,MIN,MAX-19):clamp(Math.floor(y/20)*20,MIN,MAX-19);
  const pinned=i.pinnedEntry?.view==="calendar";
  if(pinned&&!old.pinnedVisit){y=year;m=month;sel=l;follow=true;mode="days";detailSelected=false;}
  return {y,m,sel:iso(sel),mode,base,follow,detailSelected:detailSelected&&iso(sel)!==t,pinnedVisit:pinned,lastToday:t};
}
function monthSelect(st,y,m,l){
  if(y<MIN||y>MAX||m<0||m>11)return;
  st.y=y;st.m=m;st.follow=y===l.getUTCFullYear()&&m===l.getUTCMonth();st.sel=st.follow?iso(l):iso(date(y,m,1));st.detailSelected=false;st.mode="days";
}
function command(st,cmd,l){
  const step=cmd==="prev"?-1:1;
  if(cmd==="today"){st.y=l.getUTCFullYear();st.m=l.getUTCMonth();st.sel=iso(l);st.mode="days";st.follow=true;st.detailSelected=false;return;}
  if(cmd==="years"){st.mode="years";st.base=clamp(Math.floor(st.y/20)*20,MIN,MAX-19);st.follow=false;return;}
  if(cmd==="months"){st.mode="months";st.follow=false;return;}
  if(cmd==="back"){st.mode="days";return;}
  if(cmd==="prev"||cmd==="next"){
    if(st.mode==="years")st.base=clamp(st.base+step*20,MIN,MAX-19);
    else if(st.mode==="months") {st.y=clamp(st.y+step,MIN,MAX);st.sel=iso(date(st.y,st.m,1));st.detailSelected=false;}
    else{const d=date(st.y,st.m+step,1);monthSelect(st,d.getUTCFullYear(),d.getUTCMonth(),l);}
    return;
  }
  let match=/^year-(\d{4})$/.exec(cmd);
  if(match&&st.mode==="years"){const y=+match[1];if(y>=MIN&&y<=MAX){st.y=y;st.sel=iso(date(y,st.m,1));st.mode="months";st.follow=false;st.detailSelected=false;}return;}
  match=/^month-(\d{1,2})$/.exec(cmd);
  if(match&&st.mode==="months"){monthSelect(st,st.y,+match[1]-1,l);return;}
  match=/^day-(\d{4}-\d{2}-\d{2})$/.exec(cmd);
  if(match&&st.mode==="days"){
    const d=validDay(match[1]);if(d){st.y=d.getUTCFullYear();st.m=d.getUTCMonth();st.sel=iso(d);st.follow=st.sel===iso(l);st.detailSelected=!st.follow;} 
  }
}
function txt(t,x,y,size,fill,extra={}){return {text:String(t),at:[x,y],size,fill,...extra};}
function rect(x,y,w,h,r,fill,extra={}){return {rect:[x,y,w,h],r,fill,...extra};}
function line(x,y,x2,y2,stroke,width=1){return {line:[x,y,x2,y2],stroke,width,cap:"round"};}
function hit(x,y,w,h,id,r=8){return rect(x,y,w,h,r,"#00000000",{hit:{action:id},hover:{fill:"#FFFFFF12"}});}
function pill(x,y,w,h,label,id,p,active=false){return {clip:[x,y,w,h],group:[rect(x,y,w,h,h/2,active?p.accent:p.chip),txt(label,x+w/2,y+h/2+3.7,11.5,active?p.ink:p.fg,{align:"center",weight:500})],hit:{action:id},hover:{opacity:p.auto?1:.83}};}
function arrow(x,y,dir,id,p,enabled){
  const out=[line(x+dir*3.5,y-5,x-dir*2,y,p.fg,1.6),line(x-dir*2,y,x+dir*3.5,y+5,p.fg,1.6)];
  if(!enabled)return out.map(n=>({...n,opacity:.27}));
  return [...out,hit(x-13,y-14,26,28,id,8)];
}
function canvasFor(st,l,s,events,p){
  const today=iso(l),first=date(st.y,st.m,1),start=s.start==="sun"?0:1,off=(first.getUTCDay()-start+7)%7,days=date(st.y,st.m+1,0).getUTCDate(),weeks=Math.ceil((off+days)/7);
  // 宿主画布宽固定 387；内容居中内收约 12%，保持字号和点击面积。
  const LEFT=22,RIGHT=365,CENTER=193.5,X0=51,DX=47.5,ROW=42,TOP=66;
  const foot=TOP+weeks*ROW,height=st.mode==="days"?foot+41:295;
  const nodes=[rect(LEFT,0,RIGHT-LEFT,height,16,p.bg,{stroke:p.outline,width:.65})];
  const year=st.y+"年",month=(st.m+1)+"月";
  nodes.push(txt(year,35,30,19.5,p.fg,{weight:700}),hit(31,5,81,34,"years"),line(104,16,108,20,p.mut,1.1),line(108,20,112,16,p.mut,1.1),
    txt(month,121,30,19.5,p.fg,{weight:700}),hit(117,5,61,34,"months"),line(168,16,172,20,p.mut,1.1),line(172,20,176,16,p.mut,1.1));
  const prev=st.mode==="years"?st.base>MIN:st.mode==="months"?st.y>MIN:st.y>MIN||st.m>0;
  const next=st.mode==="years"?st.base+19<MAX:st.mode==="months"?st.y<MAX:st.y<MAX||st.m<11;
  nodes.push(pill(219,9,54,27,"今天","today",p),...arrow(300,22.5,1,"prev",p,prev),...arrow(336,22.5,-1,"next",p,next));
  if(st.mode==="days"){
    nodes.push(line(34,42,353,42,p.track,.7));
    for(let col=0;col<7;col++){
      const wd=(col+start)%7;
      const x=X0+DX*col,wk=(wd===0||wd===6)&&yes(s.weekend);
      if(p.auto&&wk)nodes.push(rect(x-17,44,34,18,7,p.weekendChip));
      nodes.push(txt("周"+WEEK[wd],x,58.5+(p.auto&&wk?0:1.5),12.8,wk?(p.auto?p.weekendInk:p.weekend):p.header,{align:"center",weight:700}));
    }
    for(let i=0;i<weeks*7;i++){
      const d=date(st.y,st.m,i-off+1),key=iso(d),other=d.getUTCMonth()!==st.m,allowed=d.getUTCFullYear()>=MIN&&d.getUTCFullYear()<=MAX;
      if(!allowed||other&&!yes(s.adjacent))continue;
      const x=X0+(i%7)*DX,y=TOP+Math.floor(i/7)*ROW+20.5,info=dayInfo(d,s,events),isToday=!other&&key===today,selected=!other&&st.detailSelected&&key===st.sel,wk=d.getUTCDay()===0||d.getUTCDay()===6,weekend=wk&&yes(s.weekend);
      // 两字节日保持圆形今天标记；较长节日用圆角矩形，避免字落在高亮外。
      if(isToday){
        if(width(info.short,10.6)>23)nodes.push(rect(x-21,y-19.5,42,39,12,p.accent,{stroke:p.tint,width:.8}));
        else nodes.push({circle:[x,y,19.5],fill:p.accent,stroke:p.tint,width:.8});
      }else if(selected){
        nodes.push(rect(x-21,y-19.5,42,39,11,"#00000000",{stroke:p.auto?p.fg:p.tint,width:1.15}));
        if(p.auto)nodes.push(line(x-6,y+18,x+6,y+18,p.accent,2));
      }
      if(p.auto&&!isToday&&!other&&weekend)nodes.push(rect(x-15,y-18.5,30,23,8,p.weekendChip));
      const fg=isToday?p.ink:other?p.adjacentFg:weekend?(p.auto?p.weekendInk:p.weekend):info.rest&&!p.auto?p.red:p.fg;
      const sub=isToday?p.ink:other?p.adjacentSub:p.auto?p.fg:info.festival?p.red:info.term?p.tint:info.names.length?p.tint:weekend?p.weekendSub:p.mut;
      nodes.push(txt(d.getUTCDate(),x,y-1,18,fg,{align:"center",weight:other?400:isToday||selected||weekend?700:600,opacity:other?p.adjacentFgOpacity:1}));
      if(info.short)nodes.push(txt(fit(info.short,43,10.6),x,y+14,10.6,sub,{align:"center",weight:isToday||p.auto&&!other&&(info.festival||info.term||info.names.length)?500:400,max_width:43,lines:1,opacity:other?p.adjacentSubOpacity:1}));
      if(!other&&(info.rest||info.work)){
        if(p.auto){
          const badge=info.work?"#F3C77D":"#FF9495",badgeInk=info.work?"#30200A":"#40151B";
          nodes.push(rect(x+12,y-19,12,13,5,badge,{stroke:badgeInk,width:.5}),
            txt(info.work?"班":"休",x+18,y-9.5,8.4,badgeInk,{align:"center",weight:700}));
        }else{
          if(isToday)nodes.push({circle:[x+17,y-13,6.2],fill:p.bg,stroke:p.track,width:.8});
          nodes.push(txt(info.work?"班":"休",x+17,y-10,8.4,info.work?p.work:p.red,{align:"center",weight:600}));
        }
      }
      if(!other&&info.names.length)nodes.push({circle:[x+19,y+12,1.8],fill:isToday?p.ink:p.auto?p.accent:p.tint,...(p.auto&&!isToday?{stroke:p.fg,width:.5}:{})});
      nodes.push(hit(x-23,y-20,46,41,"day-"+key,10));
    }
    nodes.push(line(34,foot,353,foot,p.track,.8));
    const shownToday=st.y===l.getUTCFullYear()&&st.m===l.getUTCMonth();
    const d=st.detailSelected?(validDay(st.sel)||first):shownToday?l:null;
    const info=d?dayInfo(d,s,events):null, detail=info?info.full.join(" · "):"";
    // 只有主动点击非今天的日期，才展示公历日期和星期；农历详情始终居中。
    if(st.detailSelected&&d&&iso(d)!==today){
      const caption=(d.getUTCMonth()+1)+"月"+d.getUTCDate()+"日 · 星期"+WEEK[d.getUTCDay()];
      nodes.push(txt(caption,CENTER,foot+15,11.5,p.fg,{align:"center",weight:600}));
      if(detail)nodes.push(txt(fit(detail,313,11),CENTER,foot+30,11,p.mut,{align:"center",max_width:313,lines:1}));
    }else if(detail){
      nodes.push(txt(fit(detail,313,12),CENTER,foot+24,12,p.mut,{align:"center",max_width:313,lines:1,weight:500}));
    }else if(!shownToday){
      nodes.push(txt(yes(s.official)&&!HOLIDAYS[st.y]?"点击日期查看详情 · 调休未收录":"点击日期查看详情",CENTER,foot+24,11,p.dim,{align:"center"}));
    }
    // 非收录年度仅在未选日期时给出轻量说明，不与详情争抢空间。
  }else{
    nodes.push(line(34,43,353,43,p.track,.8));
    const sub=st.mode==="years"?st.base+" – "+(st.base+19):st.y+"年 · 选择月份";
    nodes.push(txt(sub,CENTER,72,13,p.mut,{align:"center",weight:500}));
    const count=st.mode==="years"?20:12,cols=4,h=st.mode==="years"?33:48;
    for(let i=0;i<count;i++){
      const v=st.mode==="years"?st.base+i:i+1,active=st.mode==="years"?v===st.y:v===st.m+1;
      const x=34+i%cols*80,y=86+Math.floor(i/cols)*(h+4);
      nodes.push(rect(x,y,76,h,9,active?p.accent:p.chip),txt(st.mode==="years"?v:v+"月",x+38,y+h/2+5,14,active?p.ink:p.fg,{align:"center",weight:active?700:500}),hit(x,y,76,h,st.mode==="years"?"year-"+v:"month-"+v,9));
    }
    nodes.push(pill(148,269,92,21,"返回月历","back",p));
  }
  return {height,nodes};
}
function render(i,cmd=""){
  const s=i.settings||{},l=todayDate(i),st=normalize(i,l),events=parseEvents(s),p=theme(s);
  command(st,cmd,l);
  const title=clean(s.title,40)||"日历 · 增强版";
  const result={status:{state:"idle",label:title},canvas:canvasFor(st,l,s,events,p),storage:st,
    pinned:{text:clean(title,12),value:(l.getUTCMonth()+1)+"月"+l.getUTCDate()+"日 周"+WEEK[l.getUTCDay()],icon:"calendar"}};
  if(i.supports_pinned_primary===true)result.pinned.primary={view:"calendar"};
  return result;
}
function refresh(input){return render(input);}
function action(input){return render(input,String(input.action?.id||""));}
