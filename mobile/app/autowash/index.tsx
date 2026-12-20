import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';

export default function AutoWashScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={[s.back, { backgroundColor: colors.card }]} activeOpacity={0.8}>
          <Icon name="chevron-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: colors.text }]}>AutoWash</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <View style={s.heroIcon}><Icon name="car" size={34} color="#000" /></View>
          <Text style={[s.title, { color: colors.text }]}>Clean car.{"\n"}Pay with SunPay.</Text>
          <Text style={[s.subtitle, { color: colors.text2 }]}>Find participating Sun Autowash locations and pay with your SunPay Card.</Text>
        </View>
        <View style={[s.card, { backgroundColor: colors.card }]}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>How it works</Text>
          {[['01','Find an AutoWash'],['02','Drive in'],['03','Choose your wash'],['04','Tap your SunPay Card to pay']].map(([n,t]) => (
            <View key={n} style={s.step}><Text style={s.number}>{n}</Text><Text style={[s.stepText,{color:colors.text}]}>{t}</Text></View>
          ))}
        </View>
        <View style={[s.empty, { backgroundColor: colors.card }]}>
          <Icon name="map" size={30} color={colors.text3} />
          <Text style={[s.emptyTitle,{color:colors.text}]}>AutoWash locations are coming soon</Text>
          <Text style={[s.emptyBody,{color:colors.text2}]}>There are no participating AutoWash locations available in SunPay yet. We'll show them here when they're ready.</Text>
          <TouchableOpacity style={s.primary} onPress={() => router.push('/(tabs)/card')} activeOpacity={0.85}>
            <Text style={s.primaryText}>My SunPay Card</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/(tabs)/services')} activeOpacity={0.7} style={{ paddingVertical: 14 }}>
            <Text style={[s.emptyBody, { color: colors.text2, marginTop: 0 }]}>Explore Services</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
const s=StyleSheet.create({
 root:{flex:1}, header:{paddingTop:58,paddingHorizontal:20,paddingBottom:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}, back:{width:42,height:42,borderRadius:14,alignItems:'center',justifyContent:'center'},headerTitle:{fontFamily:Fonts.lexend.extraBold,fontSize:17},content:{padding:20,paddingBottom:40},hero:{paddingVertical:22},heroIcon:{width:68,height:68,borderRadius:22,backgroundColor:Colors.gold,alignItems:'center',justifyContent:'center',marginBottom:20},title:{fontFamily:Fonts.lexend.extraBold,fontSize:30,lineHeight:36,letterSpacing:-.7},subtitle:{fontFamily:Fonts.lexend.regular,fontSize:14,lineHeight:21,marginTop:12,maxWidth:330},card:{borderRadius:24,padding:20,marginTop:10},sectionTitle:{fontFamily:Fonts.lexend.extraBold,fontSize:16,marginBottom:8},step:{flexDirection:'row',alignItems:'center',paddingVertical:14,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'rgba(127,127,127,.15)'},number:{fontFamily:Fonts.lexend.extraBold,fontSize:12,color:Colors.gold,width:38},stepText:{fontFamily:Fonts.lexend.bold,fontSize:13},empty:{borderRadius:24,padding:24,marginTop:14,alignItems:'center'},emptyTitle:{fontFamily:Fonts.lexend.extraBold,fontSize:16,textAlign:'center',marginTop:12},emptyBody:{fontFamily:Fonts.lexend.regular,fontSize:13,lineHeight:20,textAlign:'center',marginTop:8},primary:{backgroundColor:Colors.gold,paddingVertical:14,paddingHorizontal:24,borderRadius:Radius.full,marginTop:18,...Shadow.gold},primaryText:{fontFamily:Fonts.lexend.extraBold,color:'#000',fontSize:13}
});
